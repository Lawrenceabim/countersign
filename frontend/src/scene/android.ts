import * as THREE from "three";
import file from "./android.bin?url";
import { labelShown, lightAt, openAt, shotAt, unknownAt } from "./android-story";
import { type Materials, mesh } from "./props";
import { readSculpture, type Sculpture } from "./sculpture";
import { createStage, load, type Mount, type Scene } from "./stage";
import { aiSystem } from "./system";

/** The order of the parts in the file. */
const PLATES = ["face", "left", "right", "spine", "frame", "neck"] as const;
type Plate = (typeof PLATES)[number];

/** The head is about 2.6 times life size. Lengths inside its group are those of a real head. */
const SIZE = 2.6;
const EYE = new THREE.Vector3(0.02844, 0.03612, 0.0688);
const JOINT = new THREE.Vector3(0.0625, 0.0241, -0.006);
const MIND = new THREE.Vector3(0, 0.082, 0);
/** Where each plate goes when the head opens, and how it turns on the way. */
const APART: Partial<Record<Plate, { move: THREE.Vector3; turn: THREE.Euler }>> = {
  face: { move: new THREE.Vector3(0, -0.012, 0.105), turn: new THREE.Euler(0.1, 0, 0) },
  left: { move: new THREE.Vector3(0.08, 0.012, -0.03), turn: new THREE.Euler(0, 0.25, -0.22) },
  right: { move: new THREE.Vector3(-0.08, 0.012, -0.03), turn: new THREE.Euler(0, -0.25, 0.22) },
  spine: { move: new THREE.Vector3(0, 0.055, -0.045), turn: new THREE.Euler(-0.15, 0, 0) },
};
const FINE = new THREE.Color("#f2e6d8");
const OPEN = new THREE.Color("#ff8a3d");

/** One geometry for each plate, cut from the file. */
function plates({ position, index, light, part }: Sculpture): THREE.BufferGeometry[] {
  return PLATES.map((_, id) => {
    const from = part.indexOf(id);
    const to = part.lastIndexOf(id) + 1;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(position.slice(from * 3, to * 3), 3),
    );
    const own = index.filter((point) => point >= from && point < to).map((point) => point - from);
    geometry.setIndex(new THREE.BufferAttribute(own, 1));
    geometry.computeVertexNormals();
    const shade = new Float32Array((to - from) * 3);
    for (let i = from; i < to; i++)
      shade.fill((light[i] as number) ** 1.3, (i - from) * 3, (i - from + 1) * 3);
    geometry.setAttribute("color", new THREE.BufferAttribute(shade, 3));
    return geometry;
  });
}

function turned(points: [number, number][], material: THREE.Material) {
  return mesh(
    new THREE.LatheGeometry(
      points.map(([x, y]) => new THREE.Vector2(x, y)),
      96,
    ),
    material,
  );
}

function pedestal({ basalt, brass }: Materials) {
  const group = new THREE.Group();
  const collar = turned(
    [
      [0, 0.03],
      [0.172, 0.03],
      [0.18, 0.024],
      [0.18, 0.006],
      [0.172, 0],
    ],
    brass,
  );
  const block = turned(
    [
      [0, 0],
      [0.25, 0],
      [0.26, -0.01],
      [0.26, -0.05],
      [0.2, -0.075],
      [0.185, -0.1],
      [0.185, -0.85],
      [0.21, -0.88],
      [0.3, -0.9],
      [0.3, -1.3],
    ],
    basalt,
  );
  group.add(collar, block);
  return group;
}

/** Records on a ring around the network. They are the data that the system works with. */
function records(count: number) {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ color: "#a3937f", roughness: 0.7 });
  const cards = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.0085, 0.013, 0.0009),
    material,
    count,
  );
  cards.castShadow = true;
  cards.frustumCulled = false;
  group.add(cards);
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const place = new THREE.Vector3();
  const size = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  function update(open: number, unknown: number, clock: number) {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + clock * 0.12;
      const row = (i % 3) - 1;
      // When nobody knows the source, the cards lose their order.
      const loose = unknown * Math.sin(i * 12.9 + clock * 0.7);
      const radius = 0.03 + (0.042 + 0.012 * loose) * open;
      place.set(
        Math.cos(angle) * radius,
        (row * 0.0165 + 0.016 * unknown * Math.sin(i * 7.7 + clock * 0.5)) * open,
        Math.sin(angle) * radius,
      );
      turn.setFromAxisAngle(up, Math.PI / 2 - angle + loose * 0.9);
      matrix.compose(place, turn, size.setScalar(Math.max(0.001, open)));
      cards.setMatrixAt(i, matrix);
    }
    cards.instanceMatrix.needsUpdate = true;
    material.emissive.copy(OPEN).multiplyScalar(0.75 * unknown);
    group.visible = open > 0.01;
  }
  return { group, update };
}

/** An AI system in the shape of a head. It opens to show the parts that have to be on record. */
export async function mountAndroid({ canvas, labels, signal }: Mount): Promise<Scene> {
  const stage = createStage({ canvas, labels });
  const { scene, stuff } = stage;
  const sculpture = await load(stage, file, signal, readSculpture);

  const ceramic = new THREE.MeshPhysicalMaterial({
    color: "#3a2f28",
    roughness: 0.38,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    envMapIntensity: 2.2,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  const metal = new THREE.MeshStandardMaterial({
    color: "#5b4a3e",
    roughness: 0.42,
    metalness: 0.85,
    envMapIntensity: 2.6,
    vertexColors: true,
  });
  const gilt = stuff.brass.clone();
  gilt.vertexColors = true;
  const looks: Record<Plate, THREE.Material> = {
    face: ceramic,
    left: ceramic,
    right: ceramic,
    spine: gilt,
    frame: metal,
    neck: metal,
  };

  const bust = new THREE.Group();
  bust.position.y = 1.06;
  bust.scale.setScalar(SIZE);
  const head = new THREE.Group();
  bust.add(head);
  const base = pedestal(stuff);
  base.position.y = 1.06 - 0.147 * SIZE - 0.02;
  scene.add(bust, base);

  const pieces = plates(sculpture).map((geometry, i) => {
    const name = PLATES[i] as Plate;
    const piece = mesh(geometry, looks[name]);
    (name === "neck" ? bust : head).add(piece);
    return { piece, apart: APART[name] };
  });

  const glass = new THREE.MeshPhysicalMaterial({
    color: "#0b0807",
    roughness: 0.08,
    clearcoat: 1,
    envMapIntensity: 5,
  });
  const iris = new THREE.MeshBasicMaterial({ color: FINE });
  for (const side of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(EYE.x * side, EYE.y, EYE.z);
    eye.add(mesh(new THREE.SphereGeometry(0.0143, 32, 24), glass));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0038, 0.0004, 8, 40), iris);
    ring.position.z = 0.0137;
    eye.add(ring);
    head.add(eye);

    const joint = turned(
      [
        [0, 0.006],
        [0.009, 0.006],
        [0.011, 0.0035],
        [0.0185, 0.0035],
        [0.0205, 0.0065],
        [0.0235, 0.005],
        [0.0245, 0],
        [0.0245, -0.008],
      ],
      stuff.brass,
    );
    joint.rotation.z = (-side * Math.PI) / 2;
    joint.position.set(JOINT.x * side, JOINT.y, JOINT.z);
    head.add(joint);
  }

  const mind = aiSystem(0.16);
  mind.group.position.copy(MIND);
  mind.group.scale.setScalar(0.4);
  const data = records(54);
  data.group.position.copy(MIND);
  head.add(mind.group, data.group);

  let now = 0;
  const anchors = [
    { on: pieces[0]?.piece, at: new THREE.Vector3(-0.045, 0.1, 0.07) },
    { on: pieces[1]?.piece, at: new THREE.Vector3(0.045, 0.118, 0) },
    { on: head, at: MIND.clone().add(new THREE.Vector3(0, 0.028, 0)) },
    { on: head, at: MIND.clone().add(new THREE.Vector3(0.056, 0.022, -0.046)) },
  ];

  return stage.direct({
    shotAt,
    side: -1,
    retreat: 1.25,
    labelAt(i, place) {
      const anchor = anchors[i];
      if (!anchor?.on) return 0;
      anchor.on.localToWorld(place.copy(anchor.at));
      return labelShown(i, now);
    },
    update({ time, clock, pointer, still }) {
      now = time;
      const open = openAt(time);
      const unknown = unknownAt(time);
      stage.power(lightAt(time));
      for (const { piece, apart } of pieces) {
        if (!apart) continue;
        piece.position.copy(apart.move).multiplyScalar(open);
        piece.rotation.set(apart.turn.x * open, apart.turn.y * open, apart.turn.z * open);
      }
      // It looks at the mouse a little, until it is taken apart.
      const alive = still ? 0 : 1 - open;
      head.rotation.y = 0.12 + (pointer.x * 0.28 + 0.05 * Math.sin(clock * 0.4)) * alive;
      head.rotation.x = (pointer.y * 0.1 + 0.015 * Math.sin(clock * 0.7)) * alive;
      mind.update(1, 0, clock);
      mind.group.visible = open > 0.01;
      data.update(open, unknown, clock);
      iris.color
        .copy(FINE)
        .lerp(OPEN, unknown)
        .multiplyScalar(0.75 * lightAt(time));
      head.updateWorldMatrix(true, true);
    },
  });
}
