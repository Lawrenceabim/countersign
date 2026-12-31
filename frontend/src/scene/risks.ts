import * as THREE from "three";
import { FLOOR, mesh } from "./props";
import {
  LIMIT,
  labelShown,
  limitAt,
  peakAt,
  RETURNING,
  RISKS,
  returnAt,
  riseAt,
  safeguardAt,
  shotAt,
  waveAt,
} from "./risk-story";
import { createStage, type Mount, type Scene } from "./stage";

const RADIUS = 1.12;
/** Where the landscape starts, in metres above the hall's own zero. */
const GROUND = 0.12;
const PIN = 1.2;

const LOW = new THREE.Color("#3a2c23");
const HIGH = new THREE.Color("#d8c8b4");
const HOT = new THREE.Color("#c4713b");

/** Hexagonal pins side by side in a round field. */
function pins(gap: number) {
  const places: { x: number; z: number; grain: number }[] = [];
  const row = gap * Math.sqrt(0.75);
  const rows = Math.ceil(RADIUS / row);
  for (let r = -rows; r <= rows; r++)
    for (let c = -rows - 1; c <= rows + 1; c++) {
      const [x, z] = [(c + (r % 2 ? 0.5 : 0)) * gap, r * row];
      if (Math.hypot(x, z) < RADIUS - gap / 2)
        places.push({ x, z, grain: Math.abs(Math.sin(x * 91.7 + z * 47.3)) });
    }
  const geometry = new THREE.CylinderGeometry(gap * 0.5, gap * 0.535, PIN, 6).toNonIndexed();
  geometry.computeVertexNormals();
  geometry.translate(0, -PIN / 2, 0);
  const heat = new THREE.InstancedBufferAttribute(new Float32Array(places.length), 1);
  geometry.setAttribute("heat", heat);
  const material = new THREE.MeshStandardMaterial({
    roughness: 0.42,
    metalness: 0.35,
    envMapIntensity: 1.6,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float heat; varying float vHeat;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvHeat = heat;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vHeat;")
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.85, 0.27, 0.07) * vHeat;",
      );
  };
  const field = new THREE.InstancedMesh(geometry, material, places.length);
  field.castShadow = true;
  field.receiveShadow = true;
  field.frustumCulled = false;
  field.setColorAt(0, LOW);
  return { field, places, heat };
}

/** Risks as a landscape of pins. What stands above the limit glows, until it is dealt with. */
export async function mountRisks({ canvas, labels }: Mount): Promise<Scene> {
  const stage = createStage({ canvas, labels });
  const { scene, stuff, small } = stage;

  const { field, places, heat } = pins(small ? 0.052 : 0.04);
  field.position.y = GROUND;
  const wall = GROUND - FLOOR;
  const table = mesh(
    new THREE.LatheGeometry(
      [
        [RADIUS, 0.012],
        [RADIUS + 0.035, 0.012],
        [RADIUS + 0.045, 0],
        [RADIUS + 0.045, -0.09],
        [RADIUS + 0.02, -0.11],
        [RADIUS + 0.02, -wall + 0.12],
        [RADIUS + 0.12, -wall + 0.1],
        [RADIUS + 0.12, -wall],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
      128,
    ),
    stuff.basalt,
  );
  table.position.y = GROUND;
  scene.add(field, table);

  const sheet = new THREE.MeshBasicMaterial({
    color: "#efe8de",
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const line = new THREE.MeshBasicMaterial({ color: "#efe8de", transparent: true });
  const limit = new THREE.Group();
  const pane = new THREE.Mesh(new THREE.CircleGeometry(RADIUS + 0.04, 128), sheet);
  pane.rotation.x = -Math.PI / 2;
  const edge = new THREE.Mesh(new THREE.TorusGeometry(RADIUS + 0.04, 0.0035, 8, 160), line);
  edge.rotation.x = Math.PI / 2;
  limit.add(pane, edge);
  scene.add(limit);

  const collars = RISKS.map(({ x, z, width }) => {
    const collar = mesh(new THREE.TorusGeometry(width * 1.05, 0.016, 20, 96), stuff.brass);
    collar.position.set(x, 0, z);
    collar.rotation.x = Math.PI / 2;
    scene.add(collar);
    return collar;
  });

  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  const peaks = RISKS.map(() => 0);
  let now = 0;

  return stage.direct({
    shotAt,
    retreat: 1.6,
    labelAt(i, place) {
      const risk = RISKS[i];
      if (!risk) return 0;
      place.set(risk.x, GROUND + (peaks[i] as number) + 0.03, risk.z);
      return labelShown(i, now);
    },
    update({ time, clock }) {
      now = time;
      stage.power(0.25 + 0.75 * riseAt(time));
      RISKS.forEach((_, i) => {
        peaks[i] = peakAt(i, time);
      });
      const shown = limitAt(time);
      const wave = waveAt(time);
      const front = wave * (RADIUS + 0.5) - 0.2;
      const swell = 0.05 * Math.sin(Math.PI * wave);
      places.forEach(({ x, z, grain }, pin) => {
        let height = 0.02 + grain * 0.012;
        height += 0.008 * Math.sin(x * 5 + clock * 0.6) * Math.cos(z * 4 - clock * 0.45);
        RISKS.forEach((risk, i) => {
          const far = ((x - risk.x) ** 2 + (z - risk.z) ** 2) / (2 * risk.width ** 2);
          if (far < 8) height += (peaks[i] as number) * Math.exp(-far);
        });
        if (swell > 0) height += swell * Math.exp(-(((Math.hypot(x, z) - front) / 0.09) ** 2));
        field.setMatrixAt(pin, matrix.makeTranslation(x, height, z));
        const hot = shown * Math.min(1, Math.max(0, (height - LIMIT) / 0.03));
        heat.setX(pin, hot * 0.3);
        color
          .copy(LOW)
          .lerp(HIGH, Math.min(1, height / 0.5) ** 1.2)
          .lerp(HOT, hot);
        field.setColorAt(pin, color);
      });
      field.instanceMatrix.needsUpdate = true;
      heat.needsUpdate = true;
      if (field.instanceColor) field.instanceColor.needsUpdate = true;

      limit.visible = shown > 0.001;
      limit.position.y = GROUND + LIMIT + (1 - shown) * 0.5;
      sheet.opacity = 0.07 * shown;
      line.opacity = 0.9 * shown;

      collars.forEach((collar, i) => {
        const risk = RISKS[i] as (typeof RISKS)[number];
        const down = safeguardAt(i, time);
        const loose = i === RETURNING ? returnAt(time) : 0;
        // It lies on the slope of its peak and moves with it.
        const slope = (peaks[i] as number) * Math.exp(-(1.05 ** 2) / 2);
        collar.visible = down > 0.001;
        collar.position.y = GROUND + 0.05 + slope + (1 - down) ** 2 * 0.8;
        collar.scale.setScalar(Math.min(1, down * 4) * (1 + 0.14 * loose));
        collar.rotation.set(Math.PI / 2 + 0.12 * loose, 0.1 * loose, 0);
        collar.position.x = risk.x + 0.02 * loose;
      });
    },
  });
}
