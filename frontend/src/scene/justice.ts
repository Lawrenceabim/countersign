import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { figure } from "./figure";
import file from "./justice.bin?url";
import {
  documents,
  FLOOR,
  hall,
  type Materials,
  mesh,
  PAN_FLOOR,
  plinth,
  SHEET,
  scales,
  sword,
} from "./props";
import { readSculpture } from "./sculpture";
import { between, changeAt, documentAt, STALE_DOCUMENT, shotAt, systemAt, tiltAt } from "./story";
import { aiSystem } from "./system";

const NIGHT = "#0d0a08";
/** Where the two hands close, measured on the sculpture. */
const RAISED_HAND = new THREE.Vector3(0.3555, 1.672, 0.2675);
const SWORD_HAND = new THREE.Vector3(-0.3587, 0.9287, 0.2824);
const SWORD_AXIS = new THREE.Vector3(-0.013, 0.934, 0.356).normalize();
const FORMING_SECONDS = 4.2;

function materials(): Materials {
  const standard = (options: THREE.MeshStandardMaterialParameters) =>
    new THREE.MeshStandardMaterial(options);
  return {
    brass: standard({
      color: "#b98549",
      roughness: 0.4,
      metalness: 1,
      envMapIntensity: 2.4,
      side: THREE.DoubleSide,
    }),
    steel: standard({ color: "#a59d96", roughness: 0.36, metalness: 0.55, flatShading: true }),
    paper: standard({ color: "#d9cdbc", roughness: 0.9 }),
    ink: standard({ color: "#2a1f19", roughness: 0.8 }),
    seal: standard({ color: "#a4532a", roughness: 0.45 }),
    basalt: standard({ color: "#4a3b32", roughness: 0.38, metalness: 0.05 }),
    stone: standard({ color: "#6b5a4d", roughness: 0.9 }),
  };
}

/** Light that falls in a shaft from high on the left. It is only a picture of light. */
function shaft() {
  const geometry = new THREE.CylinderGeometry(0.35, 1.5, 6.4, 48, 1, true);
  geometry.translate(0, -3.2, 0);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uPower: { value: 1 } },
    vertexShader: `varying vec2 vUv; varying float vFace;
      void main() { vUv = uv; vec4 p = modelViewMatrix * vec4(position, 1.0);
        vFace = abs(dot(normalize(normalMatrix * normal), normalize(-p.xyz))); gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying vec2 vUv; varying float vFace; uniform float uPower;
      void main() { float a = pow(vFace, 2.2) * smoothstep(0.0, 0.55, vUv.y) * uPower;
        gl_FragColor = vec4(vec3(0.95, 0.78, 0.6) * a * 0.075, 1.0); }`,
  });
  const cone = new THREE.Mesh(geometry, material);
  cone.position.set(-1.9, 5.2, -0.6);
  cone.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, -1, 0),
    new THREE.Vector3(0.36, -0.93, 0.08).normalize(),
  );
  return { cone, power: material.uniforms.uPower as { value: number } };
}

function dust(count: number) {
  const places = new Float32Array(count * 3);
  for (let i = 0; i < count; i++)
    places.set([Math.random() * 5 - 2.5, Math.random() * 3 - 0.4, Math.random() * 4 - 1.5], i * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(places, 3));
  return new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      color: "#cbb39a",
      size: 0.0055,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
}

export type Scene = {
  /** Which chapter to show, 0 to 4. Values in between are moments between chapters. */
  setTime: (time: number) => void;
  dispose: () => void;
};

/**
 * Lady Justice weighs an AI system against the evidence for it.
 * Rejects if the browser has no WebGL or the statue can't be loaded.
 */
export async function mountJustice(canvas: HTMLCanvasElement, signal: AbortSignal): Promise<Scene> {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  const small = window.matchMedia("(max-width: 1023px)").matches;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: small,
    powerPreference: "high-performance",
  });
  let sculpture: ReturnType<typeof readSculpture>;
  try {
    const response = await fetch(file, { signal });
    if (!response.ok) throw new Error(`The statue answered ${response.status}`);
    sculpture = readSculpture(await response.arrayBuffer());
  } catch (error) {
    renderer.dispose();
    throw error;
  }
  signal.throwIfAborted();

  let ratio = Math.min(window.devicePixelRatio, small ? 1.75 : 2);
  renderer.setPixelRatio(ratio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(NIGHT);
  scene.fog = new THREE.Fog(NIGHT, 4.2, 13);
  const generator = new THREE.PMREMGenerator(renderer);
  const surroundings = generator.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = surroundings.texture;
  generator.dispose();

  const key = new THREE.SpotLight("#ffe3c4", 0, 14, 0.34, 0.75, 1.6);
  key.position.set(-3.5, 3.9, 1.9);
  key.target.position.set(0.05, 0.85, 0);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(small ? 1024 : 2048);
  key.shadow.camera.near = 2;
  key.shadow.camera.far = 9;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.012;
  key.shadow.radius = 3;
  const rim = new THREE.SpotLight("#d8d3cd", 0, 12, 0.5, 0.8, 1.6);
  rim.position.set(2.5, 2.9, -2.6);
  rim.target.position.set(0, 1, 0);
  const wall = new THREE.SpotLight("#c08a5a", 0, 16, 0.8, 1, 1.4);
  wall.position.set(0, 0.2, -2.2);
  wall.target.position.set(0, 3.4, -9);
  scene.add(key, key.target, rim, rim.target, wall, wall.target);

  const stuff = materials();
  const floor = mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.MeshStandardMaterial({ color: "#241c17", roughness: 0.5, metalness: 0.1 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = FLOOR;
  const beamOfLight = shaft();
  const motes = dust(small ? 160 : 420);
  scene.add(floor, plinth(stuff), hall(stuff), beamOfLight.cone, motes);

  const person = figure(sculpture, small ? 14000 : 34000);
  scene.add(person.statue, person.cloud);

  const held = scales(stuff.brass);
  held.group.position.copy(RAISED_HAND);
  held.group.rotation.y = 0.32; // brings the inner pan in front of the robe
  scene.add(held.group);
  const system = aiSystem();
  system.group.position.y = PAN_FLOOR + 0.092;
  held.system.add(system.group);
  const papers = documents(stuff);
  held.evidence.add(...papers);

  const blade = sword(SWORD_HAND.y / SWORD_AXIS.y, stuff);
  blade.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), SWORD_AXIS);
  blade.position.copy(SWORD_HAND).addScaledVector(SWORD_AXIS, -SWORD_HAND.y / SWORD_AXIS.y);
  scene.add(blade);
  const props = [held.group, blade];

  const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 40);
  // Small screens skip the glow: it costs more than it gives there.
  let composer: EffectComposer | undefined;
  if (!small) {
    const target = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType });
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.2, 0.5, 0.9));
    composer.addPass(new OutputPass());
  }

  const cloudUniforms = (person.cloud.material as THREE.ShaderMaterial).uniforms;
  const pointer = { x: 0, y: 0 };
  const eased = { x: 0, y: 0 };
  let wanted = 0;
  let time = 0;
  let clock = 0;
  let forming = still.matches ? FORMING_SECONDS : 0;
  let tilt = 0;
  let speed = 0;

  function draw(dt: number) {
    clock += dt;
    // Someone who scrolls before the statue has formed should not wait for it.
    forming += dt * (1 + 3 * Math.min(1, wanted * 2));
    const formed = Math.min(1, forming / FORMING_SECONDS);
    time = still.matches ? Math.round(wanted) : time + (wanted - time) * (1 - Math.exp(-dt * 5));

    if (cloudUniforms.uGather) cloudUniforms.uGather.value = between(0, 0.55, formed);
    person.form.value = between(0.38, 1, formed);
    person.clock.value = clock;
    person.cloud.visible = formed < 1;
    const power = between(0.25, 0.95, formed);
    key.intensity = 46 * power;
    rim.intensity = 30 * power;
    wall.intensity = 26 * between(0, 0.7, formed);
    scene.environmentIntensity = 0.04 + 0.1 * power;
    beamOfLight.power.value = power;
    for (const prop of props) prop.visible = formed > 0.86;

    // A damped spring, so that the scales swing before they settle.
    const goal = tiltAt(time);
    const step = Math.min(dt, 1 / 30);
    speed += ((goal - tilt) * 30 - speed * 3.2) * step;
    tilt = still.matches ? goal : tilt + speed * step;
    held.beam.rotation.z = -tilt;
    held.evidence.rotation.z = tilt + speed * 0.05;
    held.system.rotation.z = tilt + speed * 0.05;

    const change = changeAt(time);
    system.update(systemAt(time), change, clock);
    papers.forEach((sheet, i) => {
      const down = documentAt(i, time);
      sheet.visible = down > 0.001;
      const lost = i === STALE_DOCUMENT ? change : 0;
      sheet.position.set(
        -0.11 * lost,
        PAN_FLOOR + 0.004 + (i + 0.5) * SHEET + (1 - down) ** 1.5 * 0.75 + 0.13 * lost,
        0.1 * lost,
      );
      sheet.rotation.x = (1 - down) * 0.7 + 0.55 * lost;
      sheet.rotation.z = -0.35 * lost + 0.04 * lost * Math.sin(clock * 1.4);
      sheet.scale.setScalar(Math.min(1, down * 5));
    });
    motes.rotation.y = clock * 0.008;
    motes.position.y = 0.05 * Math.sin(clock * 0.15);

    const ease = 1 - Math.exp(-dt * 3);
    eased.x += (pointer.x - eased.x) * ease;
    eased.y += (pointer.y - eased.y) * ease;
    const { eye, target, aside } = shotAt(time);
    // A narrow screen steps back, so that the scales still fit.
    const back = camera.aspect < 1 ? 1 + (1 - camera.aspect) * 0.75 : 1;
    const sway = still.matches ? 0 : 0.03 * Math.sin(clock * 0.22);
    const angle = eased.x * 0.1 + sway;
    const [x, z] = [(eye[0] - target[0]) * back, (eye[2] - target[2]) * back];
    camera.position.set(
      target[0] + x * Math.cos(angle) + z * Math.sin(angle),
      target[1] + (eye[1] - target[1]) * back - eased.y * 0.08 * back,
      target[2] - x * Math.sin(angle) + z * Math.cos(angle),
    );
    camera.lookAt(...target);
    // The words are on the left of a wide screen and at the bottom of a narrow one.
    const { clientWidth: width, clientHeight: height } = canvas;
    if (width >= 1024)
      camera.setViewOffset(width, height, -width * (0.19 + aside), 0, width, height);
    else camera.setViewOffset(width, height, 0, height * 0.17, width, height);
    if (composer) composer.render(dt);
    else renderer.render(scene, camera);
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    composer?.setPixelRatio(ratio);
    composer?.setSize(width, height);
    camera.aspect = width / height;
    if (cloudUniforms.uSize) cloudUniforms.uSize.value = height * ratio * 0.0105;
    draw(0);
  }

  function point(event: PointerEvent) {
    if (event.pointerType !== "mouse" || still.matches) return;
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
  }

  // It draws only while it can be seen, and only on a change for people who prefer no motion.
  let onScreen = true;
  let last = 0;
  let slow = 0;
  const loop = (now: number) => {
    const seconds = last ? (now - last) / 1000 : 0;
    last = now;
    draw(Math.min(seconds, 0.1));
    // A slow graphics chip gets fewer pixels, so that the movement stays smooth.
    slow = seconds > 1 / 38 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 40 && ratio > 0.8) {
      ratio = Math.max(0.75, ratio * 0.75);
      slow = 0;
      resize();
    }
  };
  function schedule() {
    last = 0;
    renderer.setAnimationLoop(onScreen && !document.hidden && !still.matches ? loop : null);
    if (still.matches) {
      forming = FORMING_SECONDS;
      draw(0);
    }
  }

  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  const views = new IntersectionObserver(([entry]) => {
    onScreen = entry?.isIntersecting ?? true;
    schedule();
  });
  views.observe(canvas);
  window.addEventListener("pointermove", point, { passive: true });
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
      document.removeEventListener("visibilitychange", schedule);
      still.removeEventListener("change", schedule);
      scene.traverse((object) => {
        if (
          object instanceof THREE.Mesh ||
          object instanceof THREE.LineSegments ||
          object instanceof THREE.Points
        ) {
          object.geometry.dispose();
          for (const material of [object.material].flat()) material.dispose();
        }
      });
      surroundings.dispose();
      composer?.dispose();
      renderer.dispose();
    },
  };
}
