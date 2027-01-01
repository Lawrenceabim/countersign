/** What every scene needs around it: a renderer, a camera that follows the scroll, and a clock. */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { distanceFor, type Shot } from "./camera";
import { courtroom, materials } from "./courtroom";
import { Quality } from "./quality";

export type Scene = {
  /**
   * Which chapter to show. Values in between are moments between chapters, and below 0 the scene
   * is still coming into view.
   */
  setTime: (time: number) => void;
  dispose: () => void;
};

export type Mount = {
  canvas: HTMLCanvasElement;
  /** Words that belong to a point in the scene. */
  labels: HTMLElement[];
  signal: AbortSignal;
  /**
   * Shows one moment of the story instead of following the scroll, in place of a picture of it.
   * `aspect` is the width of that picture divided by its height. The scene is cut off at the same
   * edges as the picture with `background-size: cover`, so that the change from one to the other
   * can't be seen.
   */
  portrait?: { aspect: number };
};

export type Frame = {
  time: number;
  dt: number;
  clock: number;
  /** The person asked their device for less motion. */
  still: boolean;
  /** Where the mouse is, from -1 to 1, and slowly followed. */
  pointer: { x: number; y: number };
  /** How fast the mouse or a finger moves to the right, and a push from a click. */
  push: number;
};

type Direction = {
  shotAt: (time: number) => Shot;
  update: (frame: Frame) => void;
  /** Where each label points and how visible it is. */
  labelAt?: (index: number, place: THREE.Vector3) => number;
  /** 1 keeps the words on the left clear, -1 those on the right. */
  side?: 1 | -1;
  /** How far a narrow screen steps back, so that the whole picture fits. */
  retreat?: number;
  resize?: (pixelHeight: number) => void;
  portrait?: Mount["portrait"];
};

/** The camera's angle of view, from top to bottom. */
const ANGLE = 28;

export function createStage({ canvas, labels }: Omit<Mount, "signal">) {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  // Like `lg:` in the style sheet. The canvas itself is narrower where the scroll bar takes space.
  const wide = window.matchMedia("(min-width: 1024px)");
  const small = window.matchMedia("(max-width: 1023px)").matches;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: small,
    powerPreference: "high-performance",
  });
  let quality = new Quality(window.devicePixelRatio, small);
  let screen = window.devicePixelRatio;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const stuff = materials();
  const room = courtroom(renderer, stuff, small);
  const camera = new THREE.PerspectiveCamera(ANGLE, 1, 0.05, 40);
  // Small screens skip the glow: it costs more than it gives there.
  let composer: EffectComposer | undefined;
  let glow: UnrealBloomPass | undefined;
  if (!small) {
    const target = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType });
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(room.scene, camera));
    glow = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.2, 0.5, 0.9);
    composer.addPass(glow);
    composer.addPass(new OutputPass());
  }

  function direct({
    shotAt,
    update,
    labelAt,
    side = 1,
    retreat = 0.75,
    resize: resized,
    portrait,
  }: Direction): Scene {
    const pointer = { x: 0, y: 0 };
    const eased = { x: 0, y: 0 };
    const place = new THREE.Vector3();
    let wanted = 0;
    let time = 0;
    let clock = 0;
    let push = 0;

    function aim(width: number, height: number) {
      const { eye, target, aside } = shotAt(time);
      const back = portrait ? 1 : distanceFor(camera.aspect, wide.matches, retreat);
      const sway = still.matches ? 0 : 0.03 * Math.sin(clock * 0.22);
      const angle = eased.x * (portrait ? 0.3 : 0.1) + sway;
      const [x, z] = [(eye[0] - target[0]) * back, (eye[2] - target[2]) * back];
      camera.position.set(
        target[0] + x * Math.cos(angle) + z * Math.sin(angle),
        target[1] + (eye[1] - target[1]) * back - eased.y * 0.08 * back,
        target[2] - x * Math.sin(angle) + z * Math.cos(angle),
      );
      camera.lookAt(...target);
      // The words are beside the picture on a wide screen and below it on a narrow one.
      if (portrait) {
        const cut = Math.min(1, portrait.aspect / camera.aspect);
        const half = Math.tan(THREE.MathUtils.degToRad(ANGLE / 2));
        camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(half * cut));
        camera.updateProjectionMatrix();
      } else if (wide.matches)
        camera.setViewOffset(width, height, -width * (0.19 + aside) * side, 0, width, height);
      else camera.setViewOffset(width, height, 0, height * 0.17, width, height);
      camera.updateMatrixWorld();
    }

    function draw(dt: number) {
      clock += dt;
      time = still.matches
        ? Math.max(0, Math.round(wanted))
        : time + (wanted - time) * (1 - Math.exp(-dt * 5));
      const ease = 1 - Math.exp(-dt * 3);
      const before = eased.x;
      eased.x += (pointer.x - eased.x) * ease;
      if (dt > 0) push += ((eased.x - before) / dt) * ease;
      eased.y += (pointer.y - eased.y) * ease;
      room.air(clock);
      update({ time, dt, clock, still: still.matches, pointer: eased, push });
      push = 0;
      const { clientWidth: width, clientHeight: height } = canvas;
      aim(width, height);
      labels.forEach((label, i) => {
        const shown = labelAt?.(i, place) ?? 0;
        label.style.opacity = String(shown);
        if (shown === 0) return;
        place.project(camera);
        const [x, y] = [(place.x * 0.5 + 0.5) * width, (0.5 - place.y * 0.5) * height];
        label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      });
      if (composer) composer.render(dt);
      else renderer.render(room.scene, camera);
    }

    function resize() {
      const { clientWidth: width, clientHeight: height } = canvas;
      if (!width || !height) return;
      if (screen !== window.devicePixelRatio) {
        // Another zoom, or the window has moved to another screen.
        screen = window.devicePixelRatio;
        quality = new Quality(screen, small);
      }
      const { ratio } = quality.level;
      if (glow) glow.enabled = quality.level.glow;
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      composer?.setPixelRatio(ratio);
      composer?.setSize(width, height);
      camera.aspect = width / height;
      resized?.(height * ratio);
      draw(0);
    }

    function point(event: PointerEvent) {
      // A finger on the page scrolls it. Only on the picture itself does it move the statue.
      if (event.pointerType !== "mouse" && !(portrait && event.target === canvas)) return;
      if (still.matches) return;
      pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
    }

    function knock(event: PointerEvent) {
      const box = canvas.getBoundingClientRect();
      push += event.clientX < box.left + box.width / 2 ? -1.6 : 1.6;
    }

    // It draws only while it can be seen, and only on a change for people who prefer no motion.
    let onScreen = true;
    let last = 0;
    const loop = (now: number) => {
      const seconds = last ? (now - last) / 1000 : 0;
      last = now;
      draw(Math.min(seconds, 0.1));
      // A slow graphics chip gets less to draw, so that the movement stays smooth.
      if (quality.measure(seconds)) resize();
    };
    function schedule() {
      last = 0;
      quality.restart();
      renderer.setAnimationLoop(onScreen && !document.hidden && !still.matches ? loop : null);
      if (still.matches) draw(0);
    }

    const sizes = new ResizeObserver(resize);
    sizes.observe(canvas);
    const views = new IntersectionObserver(([entry]) => {
      onScreen = entry?.isIntersecting ?? true;
      schedule();
    });
    views.observe(canvas);
    window.addEventListener("pointermove", point, { passive: true });
    if (portrait) canvas.addEventListener("pointerdown", knock);
    document.addEventListener("visibilitychange", schedule);
    still.addEventListener("change", schedule);
    resize();
    schedule();

    return {
      setTime(value) {
        const before = Math.round(wanted);
        wanted = value;
        if (still.matches && Math.round(wanted) !== before) draw(0);
      },
      dispose() {
        renderer.setAnimationLoop(null);
        sizes.disconnect();
        views.disconnect();
        window.removeEventListener("pointermove", point);
        canvas.removeEventListener("pointerdown", knock);
        document.removeEventListener("visibilitychange", schedule);
        still.removeEventListener("change", schedule);
        dispose();
      },
    };
  }

  function dispose() {
    room.dispose();
    composer?.dispose();
    renderer.dispose();
  }

  return { ...room, stuff, small, still, direct, dispose };
}

/** Loads a model for a stage. The stage is taken down if that fails. */
export async function load<T>(
  stage: { dispose: () => void },
  file: string,
  signal: AbortSignal,
  read: (data: ArrayBuffer) => T,
): Promise<T> {
  try {
    const response = await fetch(file, { signal });
    if (!response.ok) throw new Error(`${file} answered ${response.status}`);
    const model = read(await response.arrayBuffer());
    signal.throwIfAborted();
    return model;
  } catch (error) {
    stage.dispose();
    throw error;
  }
}
