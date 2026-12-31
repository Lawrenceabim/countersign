/** The dark hall that every scene plays in: its light, its columns and the dust in the air. */
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { FLOOR, hall, type Materials, mesh } from "./props";

const NIGHT = "#0d0a08";

export function materials(): Materials {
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
    basalt: standard({
      color: "#4a3b32",
      roughness: 0.38,
      metalness: 0.05,
      side: THREE.DoubleSide,
    }),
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
    // At its outline, a graphics chip may work out vFace as slightly less than 0. The power of that
    // is undefined, and some chips draw a line of black dots.
    fragmentShader: `varying vec2 vUv; varying float vFace; uniform float uPower;
      void main() { float a = pow(max(vFace, 0.0), 2.2) * smoothstep(0.0, 0.55, vUv.y) * uPower;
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

/** `power` turns up the lamps, from 0 to 1. `air` moves the dust. */
export function courtroom(renderer: THREE.WebGLRenderer, stuff: Materials, small: boolean) {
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

  const floor = mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.MeshStandardMaterial({ color: "#241c17", roughness: 0.5, metalness: 0.1 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = FLOOR;
  const beamOfLight = shaft();
  const motes = dust(small ? 160 : 420);
  scene.add(floor, hall(stuff), beamOfLight.cone, motes);

  function power(value: number, walls = value) {
    key.intensity = 46 * value;
    rim.intensity = 30 * value;
    wall.intensity = 26 * walls;
    scene.environmentIntensity = 0.04 + 0.1 * value;
    beamOfLight.power.value = value;
  }
  function air(clock: number) {
    motes.rotation.y = clock * 0.008;
    motes.position.y = 0.05 * Math.sin(clock * 0.15);
  }
  function dispose() {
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
  }
  return { scene, key, rim, power, air, dispose };
}
