/** The AI system: a network of points that assembles in its pan and later changes shape. */
import * as THREE from "three";

const NODES = 46;
const RADIUS = 0.078;
const APPROVED = new THREE.Color("#f2e6d8");
const CHANGED = new THREE.Color("#ff8a3d");

/** `light` is how strongly it lights what is around it. */
export function aiSystem(light = 1) {
  const group = new THREE.Group();
  const spin = new THREE.Group();
  group.add(spin);
  const approved: THREE.Vector3[] = [];
  const changed: THREE.Vector3[] = [];
  const scattered: THREE.Vector3[] = [];
  for (let i = 0; i < NODES; i++) {
    const y = 1 - (i / (NODES - 1)) * 2;
    const ring = Math.sqrt(1 - y * y);
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    const point = new THREE.Vector3(Math.cos(angle) * ring, y, Math.sin(angle) * ring);
    // Some points sit inside the shell, so that it has depth.
    approved.push(point.clone().multiplyScalar(RADIUS * (i % 4 === 0 ? 0.55 : 1)));
    const spike = 0.62 + 0.75 * Math.abs(Math.sin(i * 2.4));
    changed.push(point.clone().multiplyScalar(RADIUS * spike));
    scattered.push(
      point
        .clone()
        .multiplyScalar(0.55 + 0.5 * Math.abs(Math.sin(i * 7.3)))
        .add(new THREE.Vector3(0.1, 0.25, 0.1)),
    );
  }
  const pairs: [number, number][] = [];
  approved.forEach((a, i) => {
    approved
      .map((b, j) => ({ j, distance: a.distanceTo(b) }))
      .filter(({ j }) => j > i)
      .sort((x, y) => x.distance - y.distance)
      .slice(0, 4)
      .forEach(({ j }) => {
        pairs.push([i, j]);
      });
  });

  const nodeMaterial = new THREE.MeshBasicMaterial();
  const nodes = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.0036, 12, 8),
    nodeMaterial,
    NODES,
  );
  nodes.frustumCulled = false;
  const lineGeometry = new THREE.BufferGeometry();
  const ends = new Float32Array(pairs.length * 6);
  lineGeometry.setAttribute("position", new THREE.BufferAttribute(ends, 3));
  const lineMaterial = new THREE.LineBasicMaterial({ transparent: true });
  const lines = new THREE.LineSegments(lineGeometry, lineMaterial);
  lines.frustumCulled = false;
  const coreMaterial = new THREE.MeshStandardMaterial({ roughness: 0.4, flatShading: true });
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.021, 1), coreMaterial);
  const glow = new THREE.PointLight(CHANGED, 0, 1.4, 2);
  spin.add(nodes, lines, core);
  group.add(glow);

  const places = approved.map((p) => p.clone());
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();

  /** `present` assembles it, `change` turns it into the new version. */
  function update(present: number, change: number, clock: number) {
    group.visible = present > 0.001;
    if (!group.visible) return;
    places.forEach((place, i) => {
      const delay = (i / NODES) * 0.4;
      const t = Math.min(1, Math.max(0, (present - delay) / 0.6));
      place
        .copy(approved[i] as THREE.Vector3)
        .lerp(changed[i] as THREE.Vector3, change * (0.9 + 0.1 * Math.sin(clock * 3 + i)))
        .lerp(scattered[i] as THREE.Vector3, (1 - t) ** 2);
      nodes.setMatrixAt(
        i,
        matrix.makeScale(0.4 + 0.6 * t, 0.4 + 0.6 * t, 0.4 + 0.6 * t).setPosition(place),
      );
    });
    nodes.instanceMatrix.needsUpdate = true;
    pairs.forEach(([a, b], i) => {
      (places[a] as THREE.Vector3).toArray(ends, i * 6);
      (places[b] as THREE.Vector3).toArray(ends, i * 6 + 3);
    });
    (lineGeometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    color.copy(APPROVED).lerp(CHANGED, change);
    nodeMaterial.color.copy(color);
    lineMaterial.color.copy(color);
    lineMaterial.opacity = 0.42 * present ** 2;
    coreMaterial.color.copy(color);
    coreMaterial.emissive.copy(color).multiplyScalar(0.3 + 0.7 * change);
    core.scale.setScalar(Math.max(0.001, present ** 3) * (1 + 0.06 * Math.sin(clock * 2.2)));
    core.rotation.y = -clock * 0.6;
    spin.rotation.y = clock * 0.22 + change * 2;
    glow.color.copy(color);
    glow.intensity = (0.25 + 0.35 * change) * present * light;
  }
  return { group, update };
}
