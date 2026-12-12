import { presentCeramic } from "./presentation.wgsl";
import {
  rotateHeroEnvironmentDirection,
  sampleHeroEnvironmentLevel,
} from "./environment.wgsl";

// A slab of liquid metal held inside the plate. One call fills the plate with
// a single slab; both calls tear it along the corner-to-corner diagonal into
// two triangles. Raymarched in plate space.
struct MetalParams {
  resolution: vec2f,
  tanHalfFov: f32,
  aspect: f32,
  cameraPosition: vec3f,
  time: f32,
  cameraRight: vec3f,
  question: f32,
  cameraUp: vec3f,
  check: f32,
  cameraForward: vec3f,
  agitation: f32,
  plateHalf: vec2f,
  presence: f32, // 0 = gone, 1 = slab fills the plate
  split: f32, // 0 = one slab, 1 = two triangles
  environmentExposure: f32,
  scale: f32, // world units per plate unit, so the metal follows the card size
  environmentRotation: mat4x4f,
}
@group(0) @binding(0) var<uniform> params: MetalParams;
@group(0) @binding(1) var environmentTexture: texture_2d_array<f32>;
@group(0) @binding(2) var environmentSampler: sampler;

const MARGIN = 0.03; // inset from the plate edge
const CORNER = 0.07; // matches the plate's rounded corners
const THICKNESS = 0.045; // half thickness; edges are fully rounded
const GAP = 0.024; // half width of the tear between the triangles
const DEPTH = 0.12;

@vertex
fn vs_main(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let positions = array<vec2f, 3>(
    vec2f(-1.0, -1.0),
    vec2f(3.0, -1.0),
    vec2f(-1.0, 3.0),
  );
  return vec4f(positions[index], 0.0, 1.0);
}

fn sdRoundBox(p: vec2f, b: vec2f, r: f32) -> f32 {
  let q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, vec2f(0.0))) - r;
}

fn metalHalf() -> vec2f {
  return params.plateHalf - MARGIN;
}

// Signed distance from the diagonal, positive on the question (upper-left)
// side, plus the normalized position along it (-1..1).
fn diagonal(p: vec2f) -> vec2f {
  let half = metalHalf();
  let dir = normalize(half);
  return vec2f(
    p.y * dir.x - p.x * dir.y,
    dot(p, dir) / length(half),
  );
}

fn shape2d(p: vec2f) -> f32 {
  let box = sdRoundBox(p, metalHalf(), CORNER);
  let diag = diagonal(p);
  // The tear starts in the middle of the diagonal and runs out to the
  // corners, the way a liquid sheet pinches apart.
  let tear = clamp(params.split * 1.8 - abs(diag.y) * 0.8, 0.0, 1.25);
  // Untorn, the band sits deep below the surface and leaves no crease. As the
  // tear arrives it rises into a groove, then cuts through.
  let band =
    GAP * tear - abs(diag.x) - (1.0 - clamp(tear * 3.0, 0.0, 1.0)) * 0.3;
  return max(box, band);
}

fn sdf(world: vec3f) -> f32 {
  let p = world / params.scale;
  let t = params.time;
  let agitation = params.agitation;

  // Grow from the center: scale the outline, keep its proportions.
  let s = max(params.presence, 0.001);
  var d2 = shape2d(p.xy / s) * s;
  d2 += (sin(p.x * 23.0 + t * 2.4) * sin(p.y * 19.0 - t * 2.0)) *
    (0.0015 + 0.006 * agitation);

  // The face is never perfectly flat: slow swells sweep the reflection.
  let swell =
    sin(p.x * 6.5 + t * 0.8) * sin(p.y * 5.0 - t * 0.6) +
    0.6 * sin((p.x - p.y) * 9.0 + t * 1.2);
  let h = THICKNESS * max(smoothstep(0.0, 0.35, params.presence), 0.02);
  let wave = swell * (0.005 + 0.008 * agitation) *
    smoothstep(0.0, 0.5, params.presence);

  // Extrude with fully rounded edges so the rim catches the light.
  let q = vec2f(d2 + h, abs(p.z) - wave);
  let d = min(max(q.x, q.y), 0.0) + length(max(q, vec2f(0.0))) - h;
  return d * params.scale;
}

fn sdfNormal(p: vec3f) -> vec3f {
  let e = vec2f(0.0015, -0.0015);
  return normalize(
    e.xyy * sdf(p + e.xyy) +
    e.yyx * sdf(p + e.yyx) +
    e.yxy * sdf(p + e.yxy) +
    e.xxx * sdf(p + e.xxx),
  );
}

fn boxEntry(ro: vec3f, rd: vec3f, half: vec3f) -> vec2f {
  let inv = 1.0 / rd;
  let a = (-half - ro) * inv;
  let b = (half - ro) * inv;
  let lo = min(a, b);
  let hi = max(a, b);
  return vec2f(max(max(lo.x, lo.y), lo.z), min(min(hi.x, hi.y), hi.z));
}

fn environment(direction: vec3f, level: f32) -> vec3f {
  return sampleHeroEnvironmentLevel(
    environmentTexture,
    environmentSampler,
    rotateHeroEnvironmentDirection(direction, params.environmentRotation),
    level,
  ) * params.environmentExposure;
}

@fragment
fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  if (params.presence <= 0.002) {
    return vec4f(0.0);
  }
  let ndc = vec2f(
    position.x / params.resolution.x * 2.0 - 1.0,
    1.0 - position.y / params.resolution.y * 2.0,
  );
  let ro = params.cameraPosition;
  let rd = normalize(
    params.cameraForward +
    params.cameraRight * ndc.x * params.tanHalfFov * params.aspect +
    params.cameraUp * ndc.y * params.tanHalfFov,
  );

  let span = boxEntry(
    ro,
    rd,
    vec3f(params.plateHalf, DEPTH) * params.scale,
  );
  if (span.x > span.y || span.y < 0.0) {
    return vec4f(0.0);
  }

  var t = max(span.x, 0.0);
  var minD = 1e9;
  var minT = t;
  for (var i = 0; i < 80; i = i + 1) {
    let d = sdf(ro + rd * t);
    if (d < minD) {
      minD = d;
      minT = t;
    }
    if (d < 0.0004 || t > span.y) {
      break;
    }
    t += d * 0.85;
  }

  // Coverage from the closest approach gives a one-pixel antialiased edge.
  let pixel = minT * 2.0 * params.tanHalfFov / params.resolution.y;
  let alpha = 1.0 - smoothstep(0.0, pixel * 1.2, minD);
  if (alpha <= 0.0) {
    return vec4f(0.0);
  }

  let p = ro + rd * minT;
  let n = sdfNormal(p);
  let v = -rd;
  let r = reflect(rd, n);
  let facing = clamp(dot(n, v), 0.0, 1.0);
  let fresnel = pow(1.0 - facing, 5.0);

  // Each half takes the color of its call; with one call the whole slab
  // shares it.
  let plate = p.xy / params.scale / max(params.presence, 0.001);
  let questionSide = smoothstep(-0.01, 0.01, diagonal(plate).x);
  let q = clamp(params.question, 0.0, 1.0);
  let c = clamp(params.check, 0.0, 1.0);
  let blue = mix(q * (1.0 - c), q, questionSide);
  let red = mix(c, c * (1.0 - q), questionSide);
  let blueColor = vec3f(0.18, 0.46, 1.0);
  let redColor = vec3f(1.0, 0.16, 0.26);
  let tint = (blue * blueColor + red * redColor) / max(blue + red, 0.001);
  let silver = vec3f(0.90, 0.92, 0.95);
  let f0 = mix(silver, tint * 1.15 + 0.04, clamp(blue + red, 0.0, 1.0));

  // Chrome reads as chrome because of a hard horizon: bright studio above,
  // a dark floor below. Contrast is what separates metal from glossy paint.
  let horizon = smoothstep(-0.06, 0.1, r.y);
  // The floor fades from a lit band at the horizon to black straight down,
  // so the lower part of the metal keeps a gradient instead of going flat.
  let floorFalloff = mix(0.4, 0.04, smoothstep(0.0, -0.7, r.y));
  let sharp = environment(r, 0.0);
  let soft = environment(r, 1.6);
  let reflected = mix(sharp, soft, 0.15) * mix(floorFalloff, 1.4, horizon);
  var color = pow(reflected, vec3f(1.25)) * mix(f0, vec3f(1.0), fresnel) * 1.5;

  // Procedural key light so the metal always carries a bright highlight,
  // even where the studio cubemap is dark.
  let key = normalize(vec3f(-0.45, 0.75, 0.5));
  let highlight = pow(max(dot(r, key), 0.0), 90.0);
  color += mix(vec3f(1.0), f0, 0.3) * highlight * 2.2;
  color += f0 * pow(max(dot(r, key), 0.0), 8.0) * 0.12;
  // Cool bounce light from the lower right gives the floor side a reflection.
  let bounce = normalize(vec3f(0.65, -0.45, 0.6));
  color += f0 * pow(max(dot(r, bounce), 0.0), 20.0) * 0.55;

  let presented = presentCeramic(color).rgb;
  return vec4f(presented * alpha, alpha);
}
