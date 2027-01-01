/**
 * Draws the still pictures of the signed-in pages, with the things of the three scenes.
 * It isn't part of the site. `sculpture/pictures.mjs` opens `pictures.html` and saves the files.
 */
import * as THREE from "three";
import { mountAndroid } from "./android";
import { courtroom, materials } from "./courtroom";
import { figure } from "./figure";
import { mountJustice } from "./justice";
import file from "./justice.bin?url";
import { documents, PAN_FLOOR, plinth, SHEET, scales, sword } from "./props";
import { readSculpture } from "./sculpture";
import { aiSystem } from "./system";

type Vec3 = [number, number, number];
type Picture = {
  eye: Vec3;
  target: Vec3;
  /** Moves the thing to the right, in parts of the width, where no words are. */
  aside: number;
  angle?: number;
  build: (scene: THREE.Scene, stuff: ReturnType<typeof materials>) => void | Promise<void>;
};

async function statue(scene: THREE.Scene) {
  const sculpture = readSculpture(await (await fetch(file)).arrayBuffer());
  const person = figure(sculpture, 1);
  scene.add(person.statue);
}

function weighing(stuff: ReturnType<typeof materials>) {
  const held = scales(stuff.brass);
  const system = aiSystem();
  system.update(1, 0, 2);
  system.group.position.y = PAN_FLOOR + 0.092;
  held.system.add(system.group);
  documents(stuff)
    .slice(0, 4)
    .forEach((sheet, i) => {
      sheet.position.y = PAN_FLOOR + 0.004 + (i + 0.5) * SHEET;
      held.evidence.add(sheet);
    });
  const tilt = 0.07;
  held.beam.rotation.z = tilt;
  held.evidence.rotation.z = -tilt;
  held.system.rotation.z = -tilt;
  return held.group;
}

const PICTURES: Record<string, Picture> = {
  // The bands behind the titles. They are wide and low.
  justice: {
    eye: [-0.35, 1.42, 2.1],
    target: [0.14, 1.5, 0.1],
    aside: 0.02,
    build: async (scene, stuff) => {
      await statue(scene);
      const held = weighing(stuff);
      held.position.set(0.3669, 1.6535, 0.2754);
      held.rotation.y = 0.32;
      scene.add(held);
    },
  },
  documents: {
    eye: [0.42, 0.4, 0.86],
    target: [0, 0.065, 0],
    aside: 0.06,
    angle: 26,
    build: (scene, stuff) => {
      scene.add(plinth(stuff));
      const stacks: [x: number, z: number, count: number][] = [
        [-0.17, -0.08, 9],
        [0, 0.05, 5],
        [0.17, -0.1, 13],
      ];
      for (const [x, z, count] of stacks) {
        const sheets = [...documents(stuff), ...documents(stuff), ...documents(stuff)];
        sheets.slice(0, count).forEach((sheet, i) => {
          sheet.position.set(x, (i + 0.5) * SHEET, z);
          scene.add(sheet);
        });
      }
    },
  },
  columns: {
    eye: [0.3, 0.75, 4.2],
    target: [0, 1.15, -4],
    aside: 0.1,
    angle: 36,
    build: (scene, stuff) => {
      scene.add(plinth(stuff));
    },
  },
  sword: {
    eye: [0.5, 0.95, 1.5],
    target: [0, 0.85, 0],
    aside: 0.06,
    build: (scene, stuff) => {
      scene.add(plinth(stuff), sword(0.95, stuff));
    },
  },
  // For the space that a short page or column leaves.
  scales: {
    eye: [0.25, 1.15, 2.1],
    target: [0, 1.0, 0],
    aside: 0,
    build: (scene, stuff) => {
      const held = weighing(stuff);
      held.position.y = 1.3;
      held.rotation.y = 0.25;
      scene.add(held);
    },
  },
  hall: {
    eye: [0, 0.5, 5.4],
    target: [0, 1.0, -4],
    aside: 0,
    angle: 30,
    build: (scene, stuff) => {
      scene.add(plinth(stuff));
    },
  },
};

async function draw(name: string, canvas: HTMLCanvasElement) {
  if (name.startsWith("android")) {
    const scene = await mountAndroid({ canvas, labels: [], signal: new AbortController().signal });
    scene.setTime(name === "android" ? 0 : 1);
    return;
  }
  if (name === "portrait") {
    const aspect = canvas.clientWidth / canvas.clientHeight;
    const signal = new AbortController().signal;
    await mountJustice({ canvas, labels: [], signal, portrait: { aspect } });
    return;
  }
  const picture = PICTURES[name];
  if (!picture) throw new Error(`There is no picture "${name}"`);
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  const { clientWidth: width, clientHeight: height } = canvas;
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(width, height, false);
  const stuff = materials();
  const room = courtroom(renderer, stuff, false);
  await picture.build(room.scene, stuff);
  room.power(1);
  const camera = new THREE.PerspectiveCamera(picture.angle ?? 28, width / height, 0.05, 40);
  camera.position.set(...picture.eye);
  camera.lookAt(...picture.target);
  camera.setViewOffset(width, height, -width * picture.aside, 0, width, height);
  renderer.render(room.scene, camera);
}

const canvas = document.querySelector("canvas");
if (canvas)
  draw(new URLSearchParams(location.search).get("name") ?? "justice", canvas).then(() => {
    document.title = "ready";
  });
