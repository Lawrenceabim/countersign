/** The things around the figure: scales, sword, documents, plinth and hall. */
import * as THREE from "three";
import { DOCUMENTS } from "./story";

export type Materials = {
  brass: THREE.Material;
  steel: THREE.Material;
  paper: THREE.Material;
  ink: THREE.Material;
  seal: THREE.Material;
  basalt: THREE.Material;
  stone: THREE.Material;
};

export function mesh(geometry: THREE.BufferGeometry, material: THREE.Material) {
  const result = new THREE.Mesh(geometry, material);
  result.castShadow = true;
  result.receiveShadow = true;
  return result;
}

/** How thick both handles are. The fingers in `sculpture/grip.py` close around exactly this. */
const HANDLE = 0.0095;

const UP = new THREE.Vector3(0, 1, 0);

/** A rod from one point to another. */
function rod(from: THREE.Vector3, to: THREE.Vector3, radius: number, material: THREE.Material) {
  const way = to.clone().sub(from);
  const result = mesh(new THREE.CylinderGeometry(radius, radius, way.length(), 10), material);
  result.position.copy(from).addScaledVector(way, 0.5);
  result.quaternion.setFromUnitVectors(UP, way.normalize());
  return result;
}

const lathe = (points: [number, number][], material: THREE.Material, segments = 64) =>
  mesh(
    new THREE.LatheGeometry(
      points.map(([x, y]) => new THREE.Vector2(x, y)),
      segments,
    ),
    material,
  );

export const ARM = 0.265;
const CORD = 0.4;
export const PAN_FLOOR = -CORD - 0.012;

function pan(brass: THREE.Material) {
  const group = new THREE.Group();
  const dish = lathe(
    [
      [0, -0.026],
      [0.05, -0.024],
      [0.09, -0.014],
      [0.116, 0.004],
      [0.122, 0.01],
      [0.121, 0.013],
      [0.113, 0.008],
      [0.088, -0.009],
      [0.05, -0.018],
      [0, -0.02],
    ],
    brass,
    72,
  );
  dish.position.y = -CORD + 0.008;
  group.add(dish);
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2 + 0.6;
    const rim = new THREE.Vector3(Math.cos(angle) * 0.118, -CORD + 0.02, Math.sin(angle) * 0.118);
    group.add(rod(new THREE.Vector3(0, -0.02, 0), rim, 0.0014, brass));
    const bead = mesh(new THREE.SphereGeometry(0.005, 12, 8), brass);
    bead.position.copy(rim);
    group.add(bead);
  }
  const ring = mesh(new THREE.TorusGeometry(0.009, 0.0022, 8, 20), brass);
  ring.position.y = -0.012;
  group.add(ring);
  return group;
}

/** Scales that hang from the raised hand. `beam` turns, and the pans stay upright. */
export function scales(brass: THREE.Material) {
  const group = new THREE.Group();
  const end = new THREE.Vector3(0.06, 0, 0);
  group.add(rod(end, end.clone().negate(), HANDLE, brass));
  for (const side of [-1, 1]) {
    const knob = mesh(new THREE.SphereGeometry(0.0125, 20, 14), brass);
    knob.position.copy(end).multiplyScalar(side);
    // A stirrup leaves room for the hand.
    const bow = new THREE.QuadraticBezierCurve3(
      knob.position,
      new THREE.Vector3(0.062 * side, -0.09, 0),
      new THREE.Vector3(0, -0.135, 0),
    );
    group.add(knob, mesh(new THREE.TubeGeometry(bow, 24, 0.0032, 10), brass));
  }

  const beam = new THREE.Group();
  beam.position.y = -0.15;
  // The beam is thick in the middle, thin at the ends and slightly bowed.
  const outline = new THREE.Shape();
  const top = (x: number) => 0.004 + 0.012 * (1 - Math.abs(x) / ARM) ** 1.5;
  outline.moveTo(-ARM, 0);
  for (let i = 0; i <= 48; i++) {
    const x = -ARM + (i / 48) * 2 * ARM;
    outline.lineTo(x, top(x));
  }
  for (let i = 48; i >= 0; i--) {
    const x = -ARM + (i / 48) * 2 * ARM;
    outline.lineTo(x, -top(x) * 0.8);
  }
  const bar = mesh(
    new THREE.ExtrudeGeometry(outline, {
      depth: 0.007,
      bevelEnabled: true,
      bevelSize: 0.002,
      bevelThickness: 0.002,
      bevelSegments: 2,
    }),
    brass,
  );
  bar.position.z = -0.0035;
  const hub = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 40), brass);
  hub.rotation.x = Math.PI / 2;
  const needle = lathe(
    [
      [0, 0.105],
      [0.0035, 0.03],
      [0.005, 0.012],
      [0, 0.01],
    ],
    brass,
    16,
  );
  beam.add(bar, hub, needle);
  const [evidence, system] = [pan(brass), pan(brass)];
  evidence.position.x = -ARM;
  system.position.x = ARM;
  beam.add(evidence, system);
  for (const x of [-ARM, ARM]) {
    const end = mesh(new THREE.SphereGeometry(0.009, 16, 12), brass);
    end.position.x = x;
    beam.add(end);
  }
  group.add(beam);
  return { group, beam, evidence, system };
}

/** The point is at the origin and the grip is up. */
export function sword(length: number, { steel, brass, ink }: Materials) {
  const group = new THREE.Group();
  const guard = length - 0.075;
  const blade = new THREE.Shape();
  blade.moveTo(0, 0);
  blade.lineTo(0.0165, 0.085);
  blade.lineTo(0.0215, guard);
  blade.lineTo(-0.0215, guard);
  blade.lineTo(-0.0165, 0.085);
  blade.closePath();
  const steelBlade = mesh(
    new THREE.ExtrudeGeometry(blade, {
      depth: 0.0008,
      bevelEnabled: true,
      bevelThickness: 0.0042,
      bevelSize: 0.012,
      bevelOffset: -0.012,
      bevelSegments: 1,
    }),
    steel,
  );
  const cross = lathe(
    [
      [0, -0.092],
      [0.009, -0.088],
      [0.0065, -0.074],
      [0.0062, 0],
      [0.0065, 0.074],
      [0.009, 0.088],
      [0, 0.092],
    ],
    brass,
    20,
  );
  cross.rotation.z = Math.PI / 2;
  cross.position.y = guard;
  const grip = mesh(new THREE.CylinderGeometry(HANDLE, HANDLE, 0.135, 20), ink);
  grip.position.y = guard + 0.072;
  const pommel = mesh(new THREE.SphereGeometry(0.02, 32, 20), brass);
  pommel.scale.y = 0.88;
  pommel.position.y = guard + 0.154;
  group.add(steelBlade, cross, grip, pommel);
  return group;
}

export const SHEET = 0.0135;

export function documents({ paper, ink, seal }: Materials): THREE.Group[] {
  return Array.from({ length: DOCUMENTS }, (_, i) => {
    const group = new THREE.Group();
    group.add(mesh(new THREE.BoxGeometry(0.108, SHEET * 0.86, 0.142), paper));
    const [face, half] = [SHEET * 0.43 + 0.0004, 0.04];
    for (let line = 0; line < 6; line++) {
      const short = line === 5;
      const mark = new THREE.Mesh(new THREE.PlaneGeometry(short ? 0.03 : 0.08, 0.0032), ink);
      mark.rotation.x = -Math.PI / 2;
      mark.position.set(short ? -half + 0.015 : 0, face, -0.052 + line * 0.0125);
      group.add(mark);
    }
    const stamp = mesh(new THREE.CylinderGeometry(0.0125, 0.0135, 0.004, 28), seal);
    stamp.position.set(0.024, face + 0.0016, 0.046);
    group.add(stamp);
    group.rotation.y = [0.32, 0.2, 0.41, 0.27, 0.36][i % 5] as number;
    return group;
  });
}

export function plinth({ basalt }: Materials) {
  const group = new THREE.Group();
  const top = lathe(
    [
      [0, 0],
      [0.42, 0],
      [0.435, -0.008],
      [0.435, -0.05],
      [0.45, -0.065],
      [0.45, -0.12],
      [0.5, -0.135],
      [0.5, -0.3],
    ],
    basalt,
    96,
  );
  const step = lathe(
    [
      [0, -0.3],
      [0.72, -0.3],
      [0.73, -0.308],
      [0.73, -0.42],
    ],
    basalt,
    96,
  );
  group.add(top, step);
  return group;
}

export const FLOOR = -0.42;

/** A hall of fluted columns that fades into the dark. */
export function hall({ stone }: Materials) {
  const group = new THREE.Group();
  const outline: THREE.Vector2[] = [];
  const flutes = 20;
  for (let i = 0; i < flutes * 8; i++) {
    const angle = (i / (flutes * 8)) * Math.PI * 2;
    const radius = 0.34 - 0.026 * Math.abs(Math.sin((angle * flutes) / 2)) ** 0.8;
    outline.push(new THREE.Vector2(Math.cos(angle) * radius, Math.sin(angle) * radius));
  }
  const shaft = new THREE.ExtrudeGeometry(new THREE.Shape(outline), {
    depth: 6.5,
    bevelEnabled: false,
    steps: 1,
  });
  shaft.rotateX(-Math.PI / 2);
  shaft.translate(0, 0.3, 0);
  const base = new THREE.LatheGeometry(
    [
      [0.52, 0],
      [0.52, 0.12],
      [0.45, 0.13],
      [0.47, 0.17],
      [0.45, 0.21],
      [0.38, 0.23],
      [0.41, 0.27],
      [0.34, 0.31],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
    48,
  );
  const places: [number, number][] = [];
  for (let row = 0; row < 5; row++)
    for (const side of [-1, 1]) places.push([side * 2.35, -1.7 - row * 1.9]);
  for (const geometry of [shaft, base]) {
    const columns = new THREE.InstancedMesh(geometry, stone, places.length);
    places.forEach(([x, z], i) => {
      columns.setMatrixAt(i, new THREE.Matrix4().setPosition(x, FLOOR, z));
    });
    columns.receiveShadow = true;
    group.add(columns);
  }
  return group;
}
