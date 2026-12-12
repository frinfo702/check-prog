import { presentCeramic } from "./presentation.wgsl";

struct BackgroundParams {
  resolution: vec2f,
  cardCenter: vec2f,
  cardHalf: vec2f,
  stateColor: vec3f,
  question: f32,
  check: f32,
  time: f32,
}

@group(0) @binding(0) var<uniform> params: BackgroundParams;

@vertex
fn vs_main(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let positions = array<vec2f, 3>(
    vec2f(-1.0, -1.0),
    vec2f(3.0, -1.0),
    vec2f(-1.0, 3.0),
  );
  return vec4f(positions[index], 0.0, 1.0);
}

@fragment
fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let p = position.xy - params.cardCenter;
  let q = p / max(params.cardHalf, vec2f(1.0));
  let dist = length(q);

  // A dark studio backdrop inside the plate: soft key from the top-left, a
  // cool pool of light behind the metal, and a shadow on the card floor.
  var color = vec3f(0.006, 0.007, 0.009);
  color += vec3f(0.08, 0.09, 0.11) * exp(-dist * 1.7) * 0.05;
  color += params.stateColor * exp(-dist * 2.1) * 0.02;
  color += vec3f(0.03, 0.036, 0.046) *
    smoothstep(1.5, -0.1, length(q - vec2f(-0.55, -0.7)));

  let shadowDistance = length(
    (q - vec2f(0.0, 0.62)) * vec2f(1.0, 2.6),
  );
  color *= 1.0 - exp(-shadowDistance * 2.2) * 0.42;

  color *= 1.0 - 0.22 * smoothstep(0.65, 1.25, dist);
  return presentCeramic(color);
}
