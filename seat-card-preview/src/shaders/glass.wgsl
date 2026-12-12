import { presentCeramic } from "./presentation.wgsl";
import {
  rotateHeroEnvironmentDirection,
  sampleHeroEnvironment,
} from "./environment.wgsl";

struct GlassParams {
  resolution: vec2f,
  cardCenter: vec2f,
  cardHalf: vec2f,
  radius: f32,
  time: f32,
  question: f32,
  check: f32,
  ior: f32,
  reflectionStrength: f32,
  refractionPixels: f32,
  bevelPixels: f32,
  environmentExposure: f32,
  environmentRotation: mat4x4f,
}

@group(0) @binding(0) var<uniform> params: GlassParams;
@group(0) @binding(1) var sceneTexture: texture_2d<f32>;
@group(0) @binding(2) var sceneSampler: sampler;
@group(0) @binding(3) var environmentTexture: texture_2d_array<f32>;
@group(0) @binding(4) var environmentSampler: sampler;

fn sdRoundBox(p: vec2f, b: vec2f, r: f32) -> f32 {
  let q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, vec2f(0.0))) - r;
}

fn cardNormal(p: vec2f, b: vec2f, r: f32, bevel: f32) -> vec3f {
  let d = sdRoundBox(p, b, r);
  let inset = clamp(-d / bevel, 0.0, 1.0);
  let e = 1.0;
  let dx =
    sdRoundBox(p + vec2f(e, 0.0), b, r) -
    sdRoundBox(p - vec2f(e, 0.0), b, r);
  let dy =
    sdRoundBox(p + vec2f(0.0, e), b, r) -
    sdRoundBox(p - vec2f(0.0, e), b, r);
  let grad = normalize(vec2f(dx, dy));
  let slope = (1.0 - inset) * 0.95;
  let xy = -grad * slope;
  return normalize(vec3f(xy, sqrt(max(1.0 - dot(xy, xy), 0.002))));
}

fn stateColor() -> vec3f {
  let q = clamp(params.question, 0.0, 1.0);
  let c = clamp(params.check, 0.0, 1.0);
  return
    vec3f(0.62, 0.72, 0.86) * (1.0 - q) * (1.0 - c) +
    vec3f(0.16, 0.48, 1.0) * q * (1.0 - c) +
    vec3f(1.0, 0.18, 0.30) * c * (1.0 - q) +
    vec3f(0.78, 0.56, 1.0) * q * c;
}

fn lineMask(coord: f32, spacing: f32) -> f32 {
  let distanceToLine = abs(fract(coord / spacing - 0.5) - 0.5) * spacing;
  return 1.0 - smoothstep(0.0, 1.0, distanceToLine);
}

fn sampleScene(uv: vec2f) -> vec3f {
  let halfTexel = 0.5 / max(params.resolution, vec2f(1.0));
  let safeUv = clamp(uv, halfTexel, vec2f(1.0) - halfTexel);
  return textureSampleLevel(sceneTexture, sceneSampler, safeUv, 0.0).rgb;
}

@fragment
fn main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let p = position.xy - params.cardCenter;
  let d = sdRoundBox(p, params.cardHalf, params.radius);
  let inside = d <= 0.0;
  let state = stateColor();

  // Page: a near-black console with a faint drafting grid and a state halo.
  var page = vec3f(0.0045, 0.0048, 0.0055);
  let radial = exp(-length((position.xy - vec2f(0.0, -80.0)) / 680.0));
  page += vec3f(0.02, 0.022, 0.026) * radial;
  let grid = max(lineMask(p.x, 28.0), lineMask(p.y, 28.0));
  page += vec3f(0.010) * grid * 0.35;
  let halo = exp(-max(d, 0.0) / 70.0) * 0.01;
  page += state * halo;

  let shadowDistance = sdRoundBox(
    p - vec2f(0.0, 22.0),
    params.cardHalf,
    params.radius,
  );
  let shadow = exp(-max(shadowDistance, 0.0) / 46.0) * 0.55;
  page *= 1.0 - shadow * step(0.0, d);

  let pageColor = presentCeramic(page).rgb;
  if (!inside) {
    return vec4f(pageColor, 1.0);
  }

  // Bevel normal. The card is a thin plate: flat in the middle, tilted only
  // inside the outer bevel band, which is where the glass reads as an edge.
  let bevel = params.bevelPixels;
  let normal = cardNormal(p, params.cardHalf, params.radius, bevel);
  let inset = clamp(-d / bevel, 0.0, 1.0);
  let edge = 1.0 - inset;
  let facing = clamp(normal.z, 0.0, 1.0);

  let f0 = (params.ior - 1.0) / (params.ior + 1.0);
  let fresnel =
    f0 * f0 + (1.0 - f0 * f0) * pow(1.0 - facing, 5.0);

  let offset = normal.xy * params.refractionPixels * (0.18 + 0.82 * edge);  let refracted = (position.xy + offset) / max(params.resolution, vec2f(1.0));

  // A little chromatic separation and frost at the bevel; the flat center
  // stays sharp so the metal reads clearly.
  let dispersion = normal.xy * 1.0 * edge / max(params.resolution, vec2f(1.0));
  let red = sampleScene(refracted + dispersion).r;
  let green = sampleScene(refracted).g;
  let blue = sampleScene(refracted - dispersion).b;

  let frostRadius = vec2f(2.6 * edge) / max(params.resolution, vec2f(1.0));
  let frost = (
    sampleScene(refracted + vec2f(frostRadius.x, 0.0)) +
    sampleScene(refracted - vec2f(frostRadius.x, 0.0)) +
    sampleScene(refracted + vec2f(0.0, frostRadius.y)) +
    sampleScene(refracted - vec2f(0.0, frostRadius.y))
  ) * 0.25;
  let sceneColor = mix(vec3f(red, green, blue), frost, 0.28 * edge);

  let incident = vec3f(0.0, 0.0, -1.0);
  let reflectionNormal = normalize(normal + vec3f(0.18, -0.12, 0.0));
  let reflectedDirection = reflect(incident, reflectionNormal);
  let reflectedColor =
    sampleHeroEnvironment(
      environmentTexture,
      environmentSampler,
      rotateHeroEnvironmentDirection(
        reflectedDirection,
        params.environmentRotation,
      ),
    ) * params.environmentExposure;
  let reflected = presentCeramic(
    reflectedColor * params.reflectionStrength,
  ).rgb;

  var glass = mix(
    sceneColor * 0.95,
    reflected,
    clamp(fresnel, 0.0, 0.82),
  );
  glass += reflected * 0.08 * (1.0 - edge);

  // State lives on the bevel: a thin colored rim, plus a white top-edge
  // highlight where the studio light catches the plate.
  let rim = state * pow(edge, 4.0) * 0.18;
  let topHighlight =
    vec3f(1.0) * pow(clamp(-normal.y, 0.0, 1.0), 3.0) *
    pow(edge, 2.0) * 0.30;
  let sideHighlight =
    vec3f(0.8, 0.9, 1.0) * pow(clamp(-normal.x, 0.0, 1.0), 3.0) *
    pow(edge, 2.0) * 0.10;
  glass += rim + topHighlight + sideHighlight;

  // A procedural key light along the top-left bevel makes the thin plate read
  // even when the studio cubemap is dark behind the card.
  let keyDirection = normalize(vec2f(-0.55, -0.84));
  let edgeLight =
    pow(clamp(dot(normal.xy, keyDirection), 0.0, 1.0), 2.0) *
    pow(edge, 2.0) * 1.0;
  glass += vec3f(0.78, 0.88, 1.0) * edgeLight;

  // The interior needs a little lift to separate the plate from the page; the
  // metal still owns the bright values.
  let vertical = clamp(
    (p.y + params.cardHalf.y) / (2.0 * params.cardHalf.y),
    0.0,
    1.0,
  );
  glass += mix(
    vec3f(0.018, 0.021, 0.028),
    vec3f(0.006, 0.007, 0.010),
    vertical,
  );

  // Frosted bevel band and a clean white outer rim carry the glass read.
  let bevelTint = vec3f(0.05, 0.06, 0.08) * pow(edge, 1.5);
  glass += bevelTint;
  let rimLine = 1.0 - smoothstep(0.0, 1.5, abs(d + 1.0));
  glass = mix(glass, vec3f(0.8, 0.88, 0.95), rimLine * 0.45);

  let innerGlow =
    state * exp(-length(p / max(params.cardHalf, vec2f(1.0))) * 1.6) *
    0.025;
  glass += innerGlow;

  let bottom = smoothstep(
    -params.cardHalf.y,
    params.cardHalf.y,
    p.y,
  );
  glass *= 1.0 - 0.12 * bottom * (0.4 + 0.6 * edge);

  let border = 1.0 - smoothstep(0.0, 1.2, abs(d + 0.8));
  glass = mix(glass, vec3f(0.55, 0.60, 0.68), border * 0.35);
  glass += vec3f(0.35, 0.42, 0.52) * pow(edge, 2.0) * 0.08;

  let innerRing = 1.0 - smoothstep(0.0, 1.2, abs(d + 6.0));
  glass = mix(glass, state, innerRing * 0.14);

  return vec4f(glass, 1.0);
}
