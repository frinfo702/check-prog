// Glass seats with liquid metal inside, ported from seat-card-preview.
// Transparent WebGPU canvases sit over the seat map and the TA legend. Every
// seat and legend swatch is a thin glass plate; a called seat holds a slab of
// metal: one call fills the plate with a single slab, both calls tear it
// along the corner-to-corner diagonal into two triangles. Without WebGPU the
// page keeps its CSS fills.

const SHADER = /* wgsl */ `
struct Seat {
  rect: vec4f, // x, y, w, h in CSS px relative to the map
  presence: f32, // 0 = gone, 1 = slab fills the seat
  split: f32, // 0 = one slab, 1 = two triangles
  question: f32,
  check: f32,
  glow: f32, // your own seat: 0 = plain glass, 1 = lit rim and halo
  flare: f32, // 0..1 while the glow is rising fast, 0 at rest
  pad1: f32,
  pad2: f32,
  ta: vec4f, // rgb = the seat's TA color, a = 1 when the seat has one
}
struct Frame {
  size: vec2f,
  dpr: f32,
  time: f32,
}
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> seats: array<Seat>;

const GLASS_INSET = 1.5; // CSS px from the seat edge to the glass plate
const GLASS_CORNER = 4.0;
const BEVEL = 6.0; // width of the tilted glass edge
const REFRACTION = 3.0; // how far the bevel bends the metal behind it
const HALO = 8.0; // CSS px the glow may spill past the seat
const MARGIN = 4.0; // CSS px inset from the seat edge to the metal
const CORNER = 3.0;
const PILLOW = 5.0; // rounded rim width
const GAP = 1.6; // half width of the tear
const TA_FILL = 0.3; // how much of the TA color the glass body holds

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
  @location(1) @interpolate(flat) seat: u32,
}

@vertex
fn vs_main(
  @builtin(vertex_index) vertex: u32,
  @builtin(instance_index) instance: u32,
) -> VertexOut {
  let seat = seats[instance];
  let corners = array<vec2f, 6>(
    vec2f(0.0, 0.0), vec2f(1.0, 0.0), vec2f(0.0, 1.0),
    vec2f(0.0, 1.0), vec2f(1.0, 0.0), vec2f(1.0, 1.0),
  );
  // Grow every quad a little so your own seat's halo has room outside it.
  let px = seat.rect.xy - HALO + corners[vertex] * (seat.rect.zw + 2.0 * HALO);
  var out: VertexOut;
  out.local = px - seat.rect.xy - seat.rect.zw * 0.5;
  out.position = vec4f(
    px.x / frame.size.x * 2.0 - 1.0,
    1.0 - px.y / frame.size.y * 2.0,
    0.0,
    1.0,
  );
  out.seat = instance;
  return out;
}

fn sdRoundBox(p: vec2f, b: vec2f, r: f32) -> f32 {
  let q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, vec2f(0.0))) - r;
}

// Signed distance from the diagonal, positive on the question (upper-left)
// side, plus the normalized position along it. p is y-up.
fn diagonal(p: vec2f, half: vec2f) -> vec2f {
  let dir = normalize(half);
  return vec2f(p.y * dir.x - p.x * dir.y, dot(p, dir) / length(half));
}

fn shape2d(p: vec2f, half: vec2f, split: f32) -> f32 {
  let box = sdRoundBox(p, half, CORNER);
  let diag = diagonal(p, half);
  // The tear starts mid-diagonal and runs to the corners. Untorn, the band
  // sits deep below the surface and leaves no crease.
  let tear = clamp(split * 1.8 - abs(diag.y) * 0.8, 0.0, 1.25);
  let band = GAP * tear - abs(diag.x) -
    (1.0 - clamp(tear * 3.0, 0.0, 1.0)) * 100.0;
  return max(box, band);
}

fn shape(local: vec2f, seat: Seat) -> f32 {
  // Grow from the center: scale the outline, keep its proportions.
  let s = max(seat.presence, 0.001);
  let p = vec2f(local.x, -local.y) / s;
  return shape2d(p, seat.rect.zw * 0.5 - MARGIN, seat.split) * s;
}

// A procedural studio: bright sky, hard horizon, dark floor and two
// softboxes. The hard horizon is what makes the slab read as chrome.
fn studio(r: vec3f) -> vec3f {
  let sky = mix(vec3f(0.42, 0.44, 0.5), vec3f(1.15, 1.17, 1.22), smoothstep(0.0, 0.7, r.y));
  let floor = mix(vec3f(0.34), vec3f(0.02), smoothstep(0.0, -0.5, r.y));
  var color = mix(floor, sky, smoothstep(-0.03, 0.05, r.y));
  color += vec3f(1.6) * smoothstep(0.12, 0.0, abs(r.x + 0.5)) * smoothstep(-0.05, 0.15, r.y);
  color += vec3f(0.7) * smoothstep(0.1, 0.0, abs(r.x - 0.55)) * smoothstep(0.0, 0.25, r.y);
  return color;
}

fn aces(color: vec3f) -> vec3f {
  return clamp(
    (color * (2.51 * color + 0.03)) / (color * (2.43 * color + 0.59) + 0.14),
    vec3f(0.0),
    vec3f(1.0),
  );
}

fn tintOf(seat: Seat, questionSide: f32) -> vec4f {
  // Each half takes its call's color; with one call the slab shares it.
  let q = clamp(seat.question, 0.0, 1.0);
  let c = clamp(seat.check, 0.0, 1.0);
  let blue = mix(q * (1.0 - c), q, questionSide);
  let red = mix(c, c * (1.0 - q), questionSide);
  let tint = (blue * vec3f(0.18, 0.46, 1.0) + red * vec3f(1.0, 0.16, 0.26)) /
    max(blue + red, 0.001);
  return vec4f(tint, clamp(blue + red, 0.0, 1.0));
}

// Premultiplied color of the metal at a seat-local point.
fn metal(local: vec2f, seat: Seat) -> vec4f {
  if (seat.presence < 0.002) {
    return vec4f(0.0);
  }
  let d = shape(local, seat);
  let alpha = clamp(0.5 - d * frame.dpr, 0.0, 1.0);
  if (alpha <= 0.0) {
    return vec4f(0.0);
  }

  // Heightfield: a rounded rim falling off the outline, flat on top.
  let e = 0.5;
  let gradient = vec2f(
    shape(local + vec2f(e, 0.0), seat) - shape(local - vec2f(e, 0.0), seat),
    shape(local + vec2f(0.0, e), seat) - shape(local - vec2f(0.0, e), seat),
  ) / (2.0 * e);
  let rim = PILLOW * max(smoothstep(0.0, 0.35, seat.presence), 0.1);
  let u = clamp(-d / rim, 0.0, 1.0);
  let height = sqrt(max(1.0 - (1.0 - u) * (1.0 - u), 0.0025));
  var tilt = gradient * (1.0 - u) / height;

  // Slow swells keep the face from being a mirror-flat plane.
  let half = seat.rect.zw * 0.5;
  let pc = local / half;
  let t = frame.time + seat.rect.x * 0.013;
  tilt += vec2f(
    cos(pc.x * 3.2 + t * 0.8) * sin(pc.y * 2.4 - t * 0.6),
    sin(pc.x * 2.6 - t * 0.7) * cos(pc.y * 3.0 + t * 0.9),
  ) * 0.07;

  // CSS y runs down; the studio is y-up.
  let n = normalize(vec3f(tilt.x, -tilt.y, 1.0));
  let v = normalize(vec3f(0.0, 0.1, 1.0));
  var r = reflect(-v, n);
  // The top of the seat reflects higher up the studio, so the horizon
  // crosses each slab instead of painting it one flat color.
  r = normalize(r + vec3f(0.0, -pc.y * 0.2, 0.0));
  let fresnel = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0);

  let questionSide = smoothstep(
    -0.5,
    0.5,
    diagonal(vec2f(local.x, -local.y), half - MARGIN).x,
  );
  let tint = tintOf(seat, questionSide);
  let f0 = mix(vec3f(0.9, 0.92, 0.95), tint.rgb * 1.15 + 0.04, tint.a);

  var color = pow(studio(r), vec3f(1.25)) * mix(f0, vec3f(1.0), fresnel);
  let key = normalize(vec3f(-0.45, 0.75, 0.5));
  color += mix(vec3f(1.0), f0, 0.3) * pow(max(dot(r, key), 0.0), 90.0) * 2.2;

  let presented = pow(aces(color * 1.08), vec3f(1.0 / 2.2));
  return vec4f(presented * alpha, alpha);
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4f {
  let seat = seats[in.seat];
  let local = in.local;

  // The glass plate: flat in the middle, tilted only inside the bevel band,
  // which is where it reads as glass.
  let plateHalf = seat.rect.zw * 0.5 - GLASS_INSET;
  let d = sdRoundBox(local, plateHalf, GLASS_CORNER);
  let cover = clamp(0.5 - d * frame.dpr, 0.0, 1.0);
  // Your own seat's halo: soft light spilling past the rim. It widens as the
  // glow blooms, so the light seems to spread out of the glass.
  let glow = max(seat.glow, 0.0);
  let glowColor = vec3f(0.86, 0.93, 1.0);
  // The halo reaches zero before the quad edge, so it never shows a box. At
  // rest it reaches 80% of the room; the flare while the glow rises spends
  // the rest, so the light blooms outward and then settles.
  let flare = seat.flare;
  let room = HALO + GLASS_INSET - 0.5;
  let reach = max(room * (0.8 * min(glow, 1.0) + 0.2 * flare), 0.001);
  let falloff = 1.0 - clamp(max(d, 0.0) / reach, 0.0, 1.0);
  let halo = falloff * falloff * (min(glow, 1.0) * 0.8 + flare * 0.4);
  if (cover <= 0.0) {
    if (halo < 0.003) {
      discard;
    }
    return vec4f(glowColor * halo, halo);
  }
  let e = 0.5;
  let outward = normalize(vec2f(
    sdRoundBox(local + vec2f(e, 0.0), plateHalf, GLASS_CORNER) -
      sdRoundBox(local - vec2f(e, 0.0), plateHalf, GLASS_CORNER),
    sdRoundBox(local + vec2f(0.0, e), plateHalf, GLASS_CORNER) -
      sdRoundBox(local - vec2f(0.0, e), plateHalf, GLASS_CORNER),
  ) + vec2f(1e-5));
  let edge = 1.0 - clamp(-d / BEVEL, 0.0, 1.0);
  let tilt = outward * edge * edge * 0.9;
  let n = vec3f(tilt.x, -tilt.y, sqrt(max(1.0 - dot(tilt, tilt), 0.002)));

  // The bevel bends the metal behind it inward, like the preview's plate.
  let under = metal(local - tilt * REFRACTION * (0.2 + 0.8 * edge) / 0.9, seat);

  let v = normalize(vec3f(0.0, 0.1, 1.0));
  let r = normalize(reflect(-v, n) + vec3f(0.0, -local.y / plateHalf.y * 0.2, 0.0));
  let fresnel = 0.03 + 0.97 * pow(1.0 - n.z, 5.0);
  var light = aces(studio(r) * 0.9) * fresnel * 1.2;
  // A little lift toward the top separates the plate from the page.
  light += mix(vec3f(0.03, 0.034, 0.044), vec3f(0.008, 0.009, 0.012), local.y / plateHalf.y * 0.5 + 0.5);

  // A white highlight where the studio light catches the top-left bevel.
  let keyEdge = pow(max(dot(n.xy, normalize(vec2f(-0.55, 0.84))), 0.0), 2.0);
  light += vec3f(0.78, 0.88, 1.0) * keyEdge * edge * edge * 0.9;
  light += vec3f(1.0) * pow(max(n.y, 0.0), 3.0) * edge * edge * 0.4;
  // A clean outer rim line, and a thin ring in the seat's call color.
  light += vec3f(0.8, 0.88, 0.95) * (1.0 - smoothstep(0.0, 1.0, abs(d + 0.75))) * 0.32;
  let ring = 1.0 - smoothstep(0.0, 0.9, abs(d + BEVEL));
  let state = tintOf(seat, 0.5);
  light += state.rgb * ring * state.a * seat.presence * 0.35;
  // Your own seat: the rim lights up and a little light seeps into the bevel.
  light += glowColor * (1.0 - smoothstep(0.0, 1.4, abs(d + 0.75))) *
    (glow * 0.85 + flare * 0.5);
  light += glowColor * exp(d / 3.0) * glow * 0.22;

  // The glass is stained in its TA's color, faintly over metal so the call
  // color still reads, and a little stronger at the bevel.
  let stain = seat.ta.a * TA_FILL * (1.0 - under.a * 0.75) * (0.7 + 0.6 * edge);
  light += seat.ta.rgb * stain;
  // The glass body slightly darkens what is behind it, more at the bevel.
  let body = 0.1 + 0.3 * edge + stain;
  let glassColor = vec3f(0.012, 0.014, 0.02) * body + light;
  let color = glassColor * cover + under.rgb * (1.0 - body * cover);
  let alpha = min(body * cover + under.a * (1.0 - body * cover), 1.0);
  return vec4f(color, alpha);
}
`;

// Springs keep velocity, so a call toggled mid-motion redirects the metal
// instead of restarting it. Presence has no bounce so the slab never swells
// past the seat; the tear recoils a little.
const PRESENCE = { duration: 0.45, bounce: 0 };
const SPLIT = { duration: 0.55, bounce: 0.2 };
// Your seat blooms: a slow spring brings the light up, and its rising speed
// flares the halo wider and brighter before it settles. No pulse afterwards.
const GLOW = { duration: 0.7, bounce: 0.25 };
const GLOW_PEAK_SPEED = 4; // the GLOW spring's top speed, per second
// Once nothing is moving but the slow swell on visible metal, draw it at this
// rate. A seat is almost always calling during class, and full-rate redraws
// would keep every open laptop's GPU busy for the whole period.
const SWELL_FPS = 15;
const FLOATS_PER_SEAT = 16;

function stepSpring(spring, config, target, dt, snap) {
  if (snap) {
    spring.x = target;
    spring.v = 0;
    return;
  }
  const stiffness = ((2 * Math.PI) / config.duration) ** 2;
  const damping = (4 * Math.PI * (1 - config.bounce)) / config.duration;
  const steps = Math.max(1, Math.ceil(dt * 240));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    spring.v += (stiffness * (target - spring.x) - damping * spring.v) * h;
    spring.x += spring.v * h;
  }
}

// "#80b1d3" -> [r, g, b, 1]; a seat without a TA gets [0, 0, 0, 0].
function taColor(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [0, 0, 0, 0];
  const n = parseInt(m[1], 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
}

const settled = (spring, target) =>
  Math.abs(spring.x - target) < 0.001 && Math.abs(spring.v) < 0.001;

function glass(device, pipeline, format, host, plates) {
  const canvas = document.createElement("canvas");
  canvas.className = "metal";
  canvas.setAttribute("aria-hidden", "true");
  host.after(canvas);
  const context = canvas.getContext("webgpu");
  context.configure({ device, format, alphaMode: "premultiplied" });

  const seats = plates.map((el) => ({
    el,
    rect: [0, 0, 0, 0],
    presence: { x: 0, v: 0 },
    glow: { x: 0, v: 0 },
    split: { x: 0, v: 0 },
    // The metal keeps its last color while it drains away.
    question: 0,
    check: 0,
    ta: taColor(el.style.getPropertyValue("--ta")),
  }));
  const data = new Float32Array(seats.length * FLOATS_PER_SEAT);
  const frameBuffer = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const seatBuffer = device.createBuffer({
    size: data.byteLength,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: frameBuffer } },
      { binding: 1, resource: { buffer: seatBuffer } },
    ],
  });

  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let size = [1, 1];
  let dpr = 1;

  function measure() {
    dpr = Math.min(2, devicePixelRatio || 1);
    const box = host.getBoundingClientRect();
    size = [Math.max(box.width, 1), Math.max(box.height, 1)];
    Object.assign(canvas.style, {
      left: `${host.offsetLeft}px`,
      top: `${host.offsetTop}px`,
      width: `${size[0]}px`,
      height: `${size[1]}px`,
    });
    canvas.width = Math.round(size[0] * dpr);
    canvas.height = Math.round(size[1] * dpr);
    for (const seat of seats) {
      const rect = seat.el.getBoundingClientRect();
      seat.rect = [rect.left - box.left, rect.top - box.top, rect.width, rect.height];
    }
  }

  let running = false;
  let last = 0;
  let lastDraw = -Infinity;
  let elapsed = 0;

  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    const snap = reduceMotion.matches;
    if (!snap) elapsed += dt;
    const ease = snap ? 1 : 1 - Math.exp(-dt / 0.14);

    // Moving: a spring or a color is still changing, so draw every frame.
    // Swelling: metal is showing, so keep drawing, but only at SWELL_FPS.
    let moving = false;
    let swelling = false;
    seats.forEach((seat, i) => {
      const q = seat.el.classList.contains("q");
      const c = seat.el.classList.contains("c");
      if (q || c) {
        // Arriving from nothing, take the new color at once.
        const k = seat.presence.x < 0.02 ? 1 : ease;
        seat.question += (Number(q) - seat.question) * k;
        seat.check += (Number(c) - seat.check) * k;
        if (
          Math.abs(Number(q) - seat.question) > 0.001 ||
          Math.abs(Number(c) - seat.check) > 0.001
        ) {
          moving = true;
        }
      }
      const presenceTarget = q || c ? 1 : 0;
      const splitTarget = q && c ? 1 : 0;
      const glowTarget = seat.el.classList.contains("mine") ? 1 : 0;
      stepSpring(seat.presence, PRESENCE, presenceTarget, dt, snap);
      stepSpring(seat.split, SPLIT, splitTarget, dt, snap);
      stepSpring(seat.glow, GLOW, glowTarget, dt, snap);
      if (
        !settled(seat.presence, presenceTarget) ||
        !settled(seat.split, splitTarget) ||
        !settled(seat.glow, glowTarget)
      ) {
        moving = true;
      }
      if (presenceTarget) swelling = true;

      data.set(
        [
          ...seat.rect,
          Math.max(0, seat.presence.x),
          seat.split.x,
          seat.question,
          seat.check,
          seat.glow.x,
          Math.min(1, Math.max(0, seat.glow.v / GLOW_PEAK_SPEED)),
          0,
          0,
          ...seat.ta,
        ],
        i * FLOATS_PER_SEAT,
      );
    });

    running = (moving || swelling) && !snap;
    if (running) requestAnimationFrame(frame);
    if (running && !moving && now - lastDraw < 1000 / SWELL_FPS) return;
    lastDraw = now;

    device.queue.writeBuffer(frameBuffer, 0, new Float32Array([...size, dpr, elapsed]));
    device.queue.writeBuffer(seatBuffer, 0, data);
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: context.getCurrentTexture().createView(),
          clearValue: [0, 0, 0, 0],
          loadOp: "clear",
          storeOp: "store",
        },
      ],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.draw(6, seats.length);
    pass.end();
    device.queue.submit([encoder.finish()]);
  }

  function wake() {
    if (running) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }

  new ResizeObserver(() => {
    measure();
    wake();
  }).observe(host);
  new MutationObserver(wake).observe(host, {
    subtree: true,
    attributes: true,
    attributeFilter: ["class"],
  });

  measure();
  wake();
  return canvas;
}

async function start() {
  const map = document.getElementById("map");
  const adapter = await navigator.gpu?.requestAdapter();
  const device = await adapter?.requestDevice();
  if (!map || !device) return;

  const format = navigator.gpu.getPreferredCanvasFormat();
  const module = device.createShaderModule({ code: SHADER });
  const blend = {
    color: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
    alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
  };
  const pipeline = await device.createRenderPipelineAsync({
    layout: "auto",
    vertex: { module, entryPoint: "vs_main" },
    fragment: { module, entryPoint: "fs_main", targets: [{ format, blend }] },
  });

  // metal-on changes the map's padding, so set it before measuring seats.
  document.documentElement.classList.add("metal-on");
  const canvases = [
    glass(device, pipeline, format, map, [...map.querySelectorAll(".half")]),
  ];
  // The legend's swatches go through the same shader so they read as the
  // same glass as the seats; a CSS imitation would never match it.
  const legend = document.getElementById("taList");
  if (legend) {
    const swatches = [...legend.querySelectorAll(".ta-swatch")];
    canvases.push(glass(device, pipeline, format, legend, swatches));
  }
  device.lost.then(() => {
    for (const canvas of canvases) canvas.remove();
    document.documentElement.classList.remove("metal-on");
  });
}

start().catch(() => document.documentElement.classList.remove("metal-on"));
