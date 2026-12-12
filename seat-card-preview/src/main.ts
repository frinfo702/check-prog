import {
  draw,
  effect,
  frameLoop,
  init,
  sampler,
  surface,
  target,
  type Draw,
  type Effect,
  type FrameLoopHandle,
  type Gpu,
  type Surface,
  type Target,
} from "vgpu";
import { loadStudioAssets, type StudioAssets } from "./assets";
import { environmentRotationMatrix } from "./camera";
import backgroundShader from "./shaders/background.wgsl";
import glassShader from "./shaders/glass.wgsl";
import metalShader from "./shaders/metal.wgsl";

const CAMERA_POSITION = [0.55, 0.3, 6.0] as const;
const CAMERA_TARGET = [0, 0, 0] as const;
const FOV = 22;
const PLATE_HALF = [0.5, 0.625] as const;
const ENVIRONMENT_ROTATION = environmentRotationMatrix([0, -36, 0]);
const MORPH_TAU = 0.14;
const ENVIRONMENT_EXPOSURE = 1.1;

const IDLE_COLOR = [0.34, 0.37, 0.42] as const;
const QUESTION_COLOR = [0.08, 0.3, 0.9] as const;
const CHECK_COLOR = [0.9, 0.09, 0.2] as const;
const BOTH_COLOR = [0.45, 0.28, 0.9] as const;

const state = { question: true, check: false };

const canvas = document.querySelector<HTMLCanvasElement>("#stage")!;
const loading = document.querySelector<HTMLElement>("#loading")!;
const loadingText = document.querySelector<HTMLElement>("#loadingText")!;
const questionButton =
  document.querySelector<HTMLButtonElement>("#question")!;
const checkButton = document.querySelector<HTMLButtonElement>("#check")!;
const resetButton = document.querySelector<HTMLButtonElement>("#reset")!;
const status = document.querySelector<HTMLElement>("#status")!;

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const weights = {
  question: reduceMotion.matches ? 1 : 0,
  check: 0,
};

function stateColor(q: number, c: number): [number, number, number] {
  const idle = (1 - q) * (1 - c);
  const question = q * (1 - c);
  const check = c * (1 - q);
  const both = q * c;
  return [
    IDLE_COLOR[0] * idle +
      QUESTION_COLOR[0] * question +
      CHECK_COLOR[0] * check +
      BOTH_COLOR[0] * both,
    IDLE_COLOR[1] * idle +
      QUESTION_COLOR[1] * question +
      CHECK_COLOR[1] * check +
      BOTH_COLOR[1] * both,
    IDLE_COLOR[2] * idle +
      QUESTION_COLOR[2] * question +
      CHECK_COLOR[2] * check +
      BOTH_COLOR[2] * both,
  ];
}

function updateUi(): void {
  questionButton.setAttribute("aria-pressed", String(state.question));
  checkButton.setAttribute("aria-pressed", String(state.check));
  const parts: string[] = [];
  if (state.question) parts.push("質問");
  if (state.check) parts.push("チェック");
  const kinds = parts.join(" と ");
  status.textContent = kinds
    ? `この席は ${kinds} で呼び出し中です。あなたは 1 番目です。`
    : "この席は呼び出されていません。";
  const color =
    state.question && state.check
      ? "#b49bff"
      : state.question
        ? "#52a8ff"
        : state.check
          ? "#ff4d6d"
          : "#8f8f8f";
  document.documentElement.style.setProperty("--state", color);
}

questionButton.addEventListener("click", () => {
  state.question = !state.question;
  updateUi();
});
checkButton.addEventListener("click", () => {
  state.check = !state.check;
  updateUi();
});
resetButton.addEventListener("click", () => {
  state.question = false;
  state.check = false;
  updateUi();
});

// Camera basis for the raymarched metal. The camera never moves.
const CAMERA_FORWARD = normalize(
  CAMERA_TARGET.map((v, i) => v - CAMERA_POSITION[i]!),
);
const CAMERA_RIGHT = normalize(cross(CAMERA_FORWARD, [0, 1, 0]));
const CAMERA_UP = cross(CAMERA_RIGHT, CAMERA_FORWARD);

function cross(a: number[], b: number[]): number[] {
  return [
    a[1]! * b[2]! - a[2]! * b[1]!,
    a[2]! * b[0]! - a[0]! * b[2]!,
    a[0]! * b[1]! - a[1]! * b[0]!,
  ];
}

function normalize(a: number[]): number[] {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
}

// Two springs drive the metal: presence (0 gone, 1 fills the plate) and
// split (0 one slab, 1 two triangles). Springs keep velocity, so toggling
// mid-motion redirects the metal instead of restarting it. Presence has no
// bounce so the slab never swells past the plate; the tear recoils a little.
const presence = { x: 0, v: 0, duration: 0.45, bounce: 0 };
const split = { x: 0, v: 0, duration: 0.55, bounce: 0.2 };
// The metal keeps its last color while it drains away.
const metalTint = { question: 0, check: 0 };

function stepSpring(
  spring: typeof presence,
  target: number,
  dt: number,
  snap: boolean,
): number {
  if (snap) {
    spring.x = target;
    spring.v = 0;
    return 0;
  }
  const stiffness = ((2 * Math.PI) / spring.duration) ** 2;
  const damping = (4 * Math.PI * (1 - spring.bounce)) / spring.duration;
  const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    spring.v += (stiffness * (target - spring.x) - damping * spring.v) * h;
    spring.x += spring.v * h;
  }
  return Math.abs(spring.v);
}

interface CardLayout {
  readonly center: [number, number];
  readonly half: [number, number];
  readonly cssWidth: number;
  readonly cssHeight: number;
  readonly radius: number;
}

function layoutCard(size: readonly [number, number]): CardLayout {
  const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const cssHeight = Math.min(
    Math.max(320, (size[1] / dpr) * 0.64),
    600,
  );
  const cssWidth = cssHeight * 0.8;
  return {
    center: [size[0] / 2, size[1] / 2],
    half: [(cssWidth * dpr) / 2, (cssHeight * dpr) / 2],
    cssWidth,
    cssHeight,
    radius: 22 * dpr,
  };
}

async function boot(): Promise<void> {
  const abort = new AbortController();
  let gpu: Gpu | undefined;
  let canvasSurface: Surface | undefined;
  let interior: (Target & { destroy?: () => void }) | undefined;
  let backgroundDraw: Draw | undefined;
  let metalDraw: Draw | undefined;
  let glassEffect: Effect | undefined;
  let assets: StudioAssets | undefined;
  let loop: FrameLoopHandle | undefined;

  try {
    gpu = await init();
    canvasSurface = surface(gpu, canvas, { dpr: [1, 2] });
    assets = await loadStudioAssets(gpu, abort.signal);
    interior = target(gpu, {
      size: canvasSurface.size,
      format: canvasSurface.format,
      label: "seat-card-scene",
    });

    const sceneSampler = sampler(gpu, {
      minFilter: "linear",
      magFilter: "linear",
      addressModeU: "clamp-to-edge",
      addressModeV: "clamp-to-edge",
      label: "seat-card-scene-sampler",
    });
    const environmentSampler = sampler(gpu, {
      minFilter: "linear",
      magFilter: "linear",
      mipmapFilter: "linear",
      addressModeU: "clamp-to-edge",
      addressModeV: "clamp-to-edge",
      addressModeW: "clamp-to-edge",
      label: "seat-card-environment-sampler",
    });

    const currentGpu = gpu;
    const currentSurface = canvasSurface;
    const currentInterior = interior;
    const currentAssets = assets;

    backgroundDraw = draw(currentGpu, {
      shader: backgroundShader,
      vertices: 3,
      depth: false,
      label: "seat-card-background",
    });
    backgroundDraw.set({
      params: {
        resolution: currentSurface.size,
        cardCenter: [0, 0],
        cardHalf: [1, 1],
        stateColor: [0.5, 0.5, 0.5],
        question: weights.question,
        check: weights.check,
        time: 0,
      },
    });

    let metalScale = 1;
    const metalParams = (elapsed: number, agitation: number) => {
      return {
        resolution: currentSurface.size,
        tanHalfFov: Math.tan((FOV * Math.PI) / 360),
        aspect: currentSurface.size[0] / Math.max(currentSurface.size[1], 1),
        cameraPosition: CAMERA_POSITION,
        cameraRight: CAMERA_RIGHT,
        cameraUp: CAMERA_UP,
        cameraForward: CAMERA_FORWARD,
        time: elapsed,
        question: metalTint.question,
        check: metalTint.check,
        agitation,
        presence: Math.max(0, presence.x),
        split: split.x,
        plateHalf: PLATE_HALF,
        scale: metalScale,
        environmentExposure: ENVIRONMENT_EXPOSURE,
        environmentRotation: ENVIRONMENT_ROTATION,
      };
    };

    metalDraw = draw(currentGpu, {
      shader: metalShader,
      vertices: 3,
      depth: false,
      blend: "premultiplied",
      label: "seat-card-liquid-metal",
    });
    metalDraw.set({
      params: metalParams(0, 0),
      environmentTexture: currentAssets.environmentView,
      environmentSampler,
    });

    glassEffect = effect(currentGpu, glassShader, {
      set: {
        params: {
          resolution: currentSurface.size,
          cardCenter: [0, 0],
          cardHalf: [1, 1],
          radius: 22,
          time: 0,
          question: weights.question,
          check: weights.check,
          ior: 1.22,
          reflectionStrength: 1.15,
          refractionPixels: 18,
          bevelPixels: 36,
          environmentExposure: ENVIRONMENT_EXPOSURE,
          environmentRotation: ENVIRONMENT_ROTATION,
        },
        sceneTexture: currentInterior,
        sceneSampler,
        environmentTexture: currentAssets.environmentView,
        environmentSampler,
      },
    });

    await Promise.all([
      backgroundDraw.compile(currentInterior),
      metalDraw.compile(currentInterior),
      glassEffect.compile(currentSurface),
    ]);

    let cards = layoutCard(currentSurface.size);
    const applyLayout = () => {
      if (!canvasSurface) return;
      cards = layoutCard(canvasSurface.size);
      // Fit the metal inside the card's flat face, inset past the bevel.
      const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
      const worldPerPixel =
        (2 * Math.tan((FOV * Math.PI) / 360) * Math.hypot(...CAMERA_POSITION)) /
        Math.max(canvasSurface.size[1], 1);
      metalScale =
        ((cards.half[1] - 30 * dpr) * worldPerPixel) / PLATE_HALF[1];
      document.documentElement.style.setProperty(
        "--card-w",
        `${cards.cssWidth}px`,
      );
      document.documentElement.style.setProperty(
        "--card-h",
        `${cards.cssHeight}px`,
      );
    };
    applyLayout();
    canvasSurface.onResize(() => {
      if (!canvasSurface || !currentInterior) return;
      currentInterior.resize(canvasSurface.size);
      applyLayout();
    });

    let elapsed = 0;
    let last = performance.now();
    const drawFrame = () => {
      if (!metalDraw || !glassEffect) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      const smoothing = reduceMotion.matches
        ? 1
        : 1 - Math.exp(-dt / MORPH_TAU);
      weights.question +=
        ((state.question ? 1 : 0) - weights.question) * smoothing;
      weights.check +=
        ((state.check ? 1 : 0) - weights.check) * smoothing;
      if (!reduceMotion.matches) elapsed += dt;

      const q = weights.question;
      const c = weights.check;
      const called = state.question || state.check;
      if (called) {
        // Arriving from nothing, take the new color at once.
        const ease = presence.x < 0.02 ? 1 : smoothing;
        metalTint.question += (Number(state.question) - metalTint.question) * ease;
        metalTint.check += (Number(state.check) - metalTint.check) * ease;
      }
      const snap = reduceMotion.matches;
      const agitation = Math.min(
        1,
        (stepSpring(presence, called ? 1 : 0, dt, snap) +
          stepSpring(split, state.question && state.check ? 1 : 0, dt, snap)) *
          0.3,
      );

      backgroundDraw?.set({
        params: {
          resolution: currentSurface.size,
          cardCenter: cards.center,
          cardHalf: cards.half,
          stateColor: stateColor(q, c),
          question: q,
          check: c,
          time: reduceMotion.matches ? 0 : elapsed,
        },
      });

      metalDraw.set({
        params: metalParams(reduceMotion.matches ? 0 : elapsed, agitation),
      });

      glassEffect.set({
        params: {
          resolution: currentSurface.size,
          cardCenter: cards.center,
          cardHalf: cards.half,
          radius: cards.radius,
          time: reduceMotion.matches ? 0 : elapsed,
          question: q,
          check: c,
          ior: 1.22,
          reflectionStrength: 1.15,
          refractionPixels:
            18 * Math.min(2, Math.max(1, window.devicePixelRatio || 1)),
          bevelPixels:
            36 * Math.min(2, Math.max(1, window.devicePixelRatio || 1)),
          environmentExposure: ENVIRONMENT_EXPOSURE,
          environmentRotation: ENVIRONMENT_ROTATION,
        },
      });
    };

    loop = frameLoop(currentGpu, (frame) => {
      drawFrame();
      frame.pass(
        {
          target: currentInterior,
          clear: [0.004, 0.005, 0.007, 1],
        },
        (pass) => {
          pass.draw(backgroundDraw!);
          pass.draw(metalDraw!);
        },
      );
      frame.pass(currentSurface, glassEffect!);
    });

    updateUi();
    loading.classList.add("is-hidden");
    canvas.classList.add("is-ready");
    window.setTimeout(() => loading.remove(), 500);

    const cleanup = () => {
      loop?.stop();
      abort.abort();
      assets?.dispose();
      interior?.destroy?.();
      currentGpu.dispose();
    };
    window.addEventListener("pagehide", cleanup, { once: true });
    import.meta.hot?.dispose(cleanup);
  } catch (error) {
    console.error(error);
    loadingText.textContent =
      "WebGPU を開始できませんでした。Chrome で開いてください。";
    loading.classList.add("is-error");
  }
}

void boot();
