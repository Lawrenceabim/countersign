import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { DOCUMENTS, documentProgress, type Swing, swing, targetTilt, UNBALANCED } from "./balance";

const COBALT = 0x1f2bd6;
const INK = 0x0d1040;
const SIGNAL = 0xffd21f;
const PALE = 0xb9c1ff;

const ARM = 2.15;
const CHAIN = 1.75;
const BEAM_Y = 4.1;

const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
  const result = new THREE.Mesh(geometry, material);
  result.castShadow = true;
  result.receiveShadow = true;
  return result;
};

/** A fluted column. The outline is a circle with shallow grooves. */
function column(stone: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const outline = new THREE.Shape();
  for (let i = 0; i <= 160; i++) {
    const angle = (i / 160) * Math.PI * 2;
    const radius = 0.5 - 0.045 * Math.abs(Math.sin(angle * 9));
    const [x, y] = [Math.cos(angle) * radius, Math.sin(angle) * radius];
    if (i === 0) outline.moveTo(x, y);
    else outline.lineTo(x, y);
  }
  const shaft = mesh(
    new THREE.ExtrudeGeometry(outline, { depth: 7, bevelEnabled: false, curveSegments: 1 }),
    stone,
  );
  shaft.rotation.x = -Math.PI / 2;
  shaft.position.y = 0.45;
  group.add(shaft);
  for (const [y, size] of [
    [0.12, 1.35],
    [0.34, 1.15],
    [7.55, 1.15],
    [7.8, 1.4],
  ] as const) {
    const slab = mesh(new THREE.BoxGeometry(size, 0.24, size), stone);
    slab.position.y = y;
    group.add(slab);
  }
  return group;
}

/** The AI system: a network of nodes around a bright core. */
function network(): { group: THREE.Group; shell: THREE.Group } {
  const group = new THREE.Group();
  const shell = new THREE.Group();
  const points: THREE.Vector3[] = [];
  const count = 26;
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const ring = Math.sqrt(1 - y * y);
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    points.push(new THREE.Vector3(Math.cos(angle) * ring, y, Math.sin(angle) * ring));
  }
  const nodes = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.058, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.5 }),
    count,
  );
  const lines: THREE.Vector3[] = [];
  points.forEach((point, i) => {
    point.multiplyScalar(0.72);
    nodes.setMatrixAt(i, new THREE.Matrix4().setPosition(point));
  });
  points.forEach((a, i) => {
    for (const b of points.slice(i + 1)) if (a.distanceTo(b) < 0.62) lines.push(a, b);
    if (i % 4 === 0) lines.push(a, new THREE.Vector3());
  });
  shell.add(
    nodes,
    new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(lines),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 }),
    ),
  );
  const core = mesh(
    new THREE.IcosahedronGeometry(0.3, 0),
    new THREE.MeshStandardMaterial({ color: PALE, emissive: PALE, emissiveIntensity: 0.7 }),
  );
  shell.add(core);
  group.add(shell);
  return { group, shell };
}

function pan(gold: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const profile = [
    [0, 0],
    [0.55, 0.02],
    [0.95, 0.12],
    [1.1, 0.27],
    [1.13, 0.27],
    [0.98, 0.07],
    [0.55, -0.05],
    [0, -0.07],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const dish = mesh(new THREE.LatheGeometry(profile, 72), gold);
  dish.position.y = -CHAIN;
  group.add(dish);
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2 + 0.5;
    const end = new THREE.Vector3(Math.cos(angle) * 1.1, -CHAIN + 0.27, Math.sin(angle) * 1.1);
    const cord = mesh(new THREE.CylinderGeometry(0.014, 0.014, end.length(), 6), gold);
    cord.position.copy(end).multiplyScalar(0.5);
    cord.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), end.clone().normalize());
    group.add(cord);
  }
  return group;
}

function paper(isTop: boolean, white: THREE.Material, ink: THREE.Material, gold: THREE.Material) {
  const group = new THREE.Group();
  group.add(mesh(new THREE.BoxGeometry(0.98, 0.12, 1.2), white));
  if (isTop) {
    for (let i = 0; i < 4; i++) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(i === 3 ? 0.34 : 0.66, 0.01, 0.045), ink);
      line.position.set(i === 3 ? -0.16 : 0, 0.064, -0.4 + i * 0.16);
      group.add(line);
    }
    const seal = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 3), gold);
    seal.position.set(0.2, 0.08, 0.38);
    group.add(seal);
  }
  return group;
}

export type Courtroom = { dispose: () => void };

/**
 * A courtroom where an AI system is weighed against the evidence for it.
 * Throws if the browser has no WebGL. The caller then shows the page without it.
 */
export function mountCourtroom(canvas: HTMLCanvasElement): Courtroom {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COBALT);
  scene.fog = new THREE.Fog(COBALT, 13, 30);
  const generator = new THREE.PMREMGenerator(renderer);
  const surroundings = generator.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = surroundings.texture;
  scene.environmentIntensity = 0.45;
  generator.dispose();

  const sun = new THREE.DirectionalLight(0xffffff, 2.6);
  sun.position.set(-5, 11, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -8;
  sun.shadow.camera.right = sun.shadow.camera.top = 8;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  const stone = new THREE.MeshStandardMaterial({ color: 0x3c49ee, roughness: 0.85 });
  const wood = new THREE.MeshPhysicalMaterial({
    color: INK,
    roughness: 0.6,
    specularIntensity: 0.15,
  });
  const gold = new THREE.MeshStandardMaterial({
    color: SIGNAL,
    roughness: 0.32,
    metalness: 0.35,
    side: THREE.DoubleSide, // the pans are open bowls
  });
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });

  const floor = mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.MeshStandardMaterial({ color: 0x2532e0, roughness: 0.9 }),
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  // The bench: two steps, a panelled front and a top that the scale stands on.
  const bench = new THREE.Group();
  for (const [y, width, height, depth, material] of [
    [0.14, 8.4, 0.28, 4.4, stone],
    [0.4, 7.4, 0.26, 3.6, stone],
    [1.0, 6.2, 1.0, 2.1, wood],
    [1.56, 6.7, 0.14, 2.5, wood],
  ] as const) {
    const part = mesh(new THREE.BoxGeometry(width, height, depth), material);
    part.position.y = y;
    bench.add(part);
  }
  for (let i = -2; i <= 2; i++) {
    const frame = mesh(
      new THREE.BoxGeometry(0.98, 0.66, 0.06),
      new THREE.MeshPhysicalMaterial({ color: 0x1a2178, roughness: 0.6, specularIntensity: 0.15 }),
    );
    frame.position.set(i * 1.17, 1.0, 1.06);
    bench.add(frame);
  }
  scene.add(bench);

  for (let i = 0; i < 7; i++) {
    const angle = ((i - 3) / 3) * 0.95;
    const pillar = column(stone);
    pillar.position.set(Math.sin(angle) * 9.5, 0, -Math.cos(angle) * 9.5 + 3.2);
    pillar.rotation.y = -angle;
    scene.add(pillar);
  }

  const scale = new THREE.Group();
  scale.position.y = 1.63;
  const foot = mesh(new THREE.CylinderGeometry(0.62, 0.82, 0.16, 64), gold);
  foot.position.y = 0.08;
  const post = mesh(new THREE.CylinderGeometry(0.065, 0.11, BEAM_Y - 1.63, 32), gold);
  post.position.y = (BEAM_Y - 1.63) / 2;
  const beam = new THREE.Group();
  beam.position.y = BEAM_Y - 1.63;
  const bar = mesh(new THREE.CylinderGeometry(0.055, 0.055, ARM * 2, 24), gold);
  bar.rotation.z = Math.PI / 2;
  beam.add(bar, mesh(new THREE.SphereGeometry(0.17, 32, 24), gold));
  const finial = mesh(new THREE.ConeGeometry(0.2, 0.42, 3), gold);
  finial.position.y = 0.38;
  beam.add(finial);
  const left = pan(gold);
  left.position.x = -ARM;
  const right = pan(gold);
  right.position.x = ARM;
  beam.add(left, right);
  scale.add(foot, post, beam);
  scene.add(scale);

  const ai = network();
  ai.group.position.y = -CHAIN + 0.86;
  left.add(ai.group);
  const papers = Array.from({ length: DOCUMENTS }, (_, i) => {
    const sheet = paper(i === DOCUMENTS - 1, white, wood, gold);
    sheet.rotation.y = 0.35 + (i % 2 ? 0.14 : -0.1);
    right.add(sheet);
    return sheet;
  });

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
  const look = new THREE.Vector3(0, 3, 0);
  const pointer = { x: 0, y: 0 };
  const eased = { x: 0, y: 0 };
  let seconds = 0;
  let state: Swing = { angle: UNBALANCED, speed: 0 };

  function draw(dt: number) {
    seconds += dt;
    if (still.matches) {
      seconds = 60;
      state = { angle: 0, speed: 0 };
    } else {
      state = swing(state, targetTilt(seconds), dt);
      ai.shell.rotation.y += dt * 0.35;
    }
    beam.rotation.z = state.angle;
    left.rotation.z = right.rotation.z = -state.angle;
    papers.forEach((sheet, i) => {
      const progress = documentProgress(i, seconds);
      sheet.visible = progress > 0;
      sheet.position.y = -CHAIN + 0.11 + i * 0.14 + (1 - progress) * 4.2;
    });
    const ease = 1 - Math.exp(-dt * 4);
    eased.x += (pointer.x - eased.x) * ease;
    eased.y += (pointer.y - eased.y) * ease;
    const distance = camera.aspect < 1 ? 13 / Math.max(camera.aspect, 0.6) : 13;
    camera.position.set(eased.x * 1.6, 4.1 - eased.y * 0.7, distance);
    camera.lookAt(look);
    renderer.render(scene, camera);
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // On a wide screen the words are on the left, so the scale moves to the right.
    if (camera.aspect > 1.35) camera.setViewOffset(width, height, -width * 0.23, 0, width, height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    draw(0);
  }

  function point(event: PointerEvent) {
    if (event.pointerType !== "mouse" || still.matches) return;
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
  }

  // It draws only while it can be seen, and not at all for people who prefer no motion.
  let onScreen = true;
  let last = 0;
  const loop = (now: number) => {
    draw(last ? Math.min((now - last) / 1000, 0.1) : 0);
    last = now;
  };
  function schedule() {
    last = 0;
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
  document.addEventListener("visibilitychange", schedule);
  still.addEventListener("change", schedule);
  resize();
  schedule();

  return {
    dispose() {
      renderer.setAnimationLoop(null);
      sizes.disconnect();
      views.disconnect();
      window.removeEventListener("pointermove", point);
      document.removeEventListener("visibilitychange", schedule);
      still.removeEventListener("change", schedule);
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) {
          object.geometry.dispose();
          for (const material of [object.material].flat()) material.dispose();
        }
      });
      surroundings.dispose();
      renderer.dispose();
    },
  };
}
