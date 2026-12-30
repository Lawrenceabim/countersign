/** The statue, and the cloud of points that it forms from. */
import * as THREE from "three";
import { Part, type Sculpture } from "./sculpture";

const TINT: Record<number, string> = {
  [Part.skin]: "#c9bfb3",
  [Part.robe]: "#b3a89b",
  [Part.hair]: "#9c9084",
  [Part.blindfold]: "#1b1411",
  [Part.sash]: "#8f7f70",
  [Part.belt]: "#a8763f",
};

const NOISE = /* glsl */ `
float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
    f.z);
}`;

export type Figure = {
  statue: THREE.Mesh;
  cloud: THREE.Points;
  /** 0 is only points, 1 is only stone. */
  form: { value: number };
  clock: { value: number };
};

export function figure(sculpture: Sculpture, pointCount: number): Figure {
  const { position, index, light, part } = sculpture;
  const count = position.length / 3;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeVertexNormals();
  const colors = new Float32Array(count * 3);
  const tints = Object.fromEntries(
    Object.entries(TINT).map(([key, value]) => [key, new THREE.Color(value)]),
  );
  for (let i = 0; i < count; i++) {
    const tint = tints[part[i] as number] as THREE.Color;
    // Light that bounces between folds is warm, so the shade is brown and not black.
    const shade = Math.min(1, 0.2 + (light[i] as number) * 1.05);
    colors[i * 3] = tint.r * (0.16 + 0.84 * shade);
    colors[i * 3 + 1] = tint.g * (0.1 + 0.9 * shade);
    colors[i * 3 + 2] = tint.b * (0.07 + 0.93 * shade);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));

  const form = { value: 1 };
  const clock = { value: 0 };
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.62,
    side: THREE.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uForm = form;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPlace;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPlace = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\nvarying vec3 vPlace;\nuniform float uForm;\n${NOISE}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float edge = uForm * 2.1 - 0.15 - vPlace.y - 0.16 * noise(vPlace * 26.0) - 0.05 * noise(vPlace * 90.0);
        if (edge < 0.0) discard;
        // faint veins and pores, so that the stone does not look like plastic
        float vein = noise(vPlace * vec3(9.0, 5.0, 9.0) + 2.0 * noise(vPlace * 14.0));
        diffuseColor.rgb *= 0.9 + 0.16 * vein + 0.07 * (noise(vPlace * 420.0) - 0.5);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.46, 0.2) * 2.4 * smoothstep(0.045, 0.0, edge) * step(uForm, 0.995);`,
      );
  };
  const statue = new THREE.Mesh(geometry, material);
  statue.castShadow = true;
  statue.receiveShadow = true;

  const places = new Float32Array(pointCount * 3);
  const drift = new Float32Array(pointCount * 4);
  for (let i = 0; i < pointCount; i++) {
    // The head, hands and belt have the most detail. Most of those points are passed over,
    // so that the cloud is even.
    let pick = Math.floor(Math.random() * count);
    while (part[pick] !== Part.robe && Math.random() < 0.72) {
      pick = Math.floor(Math.random() * count);
    }
    const from = pick * 3;
    for (let axis = 0; axis < 3; axis++) places[i * 3 + axis] = position[from + axis] as number;
    const angle = Math.random() * Math.PI * 2;
    const radius = 0.5 + Math.random() ** 1.6 * 2.2;
    drift.set(
      [
        Math.cos(angle) * radius,
        Math.random() * 1.6 - 0.5,
        Math.sin(angle) * radius,
        Math.random(),
      ],
      i * 4,
    );
  }
  const cloudGeometry = new THREE.BufferGeometry();
  cloudGeometry.setAttribute("position", new THREE.BufferAttribute(places, 3));
  cloudGeometry.setAttribute("drift", new THREE.BufferAttribute(drift, 4));
  const cloud = new THREE.Points(
    cloudGeometry,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uForm: form, uClock: clock, uSize: { value: 1 }, uGather: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 drift;
        uniform float uForm, uClock, uSize, uGather;
        varying float vLight;
        void main() {
          float t = smoothstep(drift.w * 0.45, 0.55 + drift.w * 0.45, uGather);
          vec3 away = drift.xyz;
          float turn = (1.0 - t) * 2.4 + uClock * 0.12 * (1.0 - t);
          away.xz = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * away.xz;
          vec3 place = mix(position + away, position, t);
          place += 0.004 * sin(uClock * 1.7 + drift.w * 40.0 + position * 30.0);
          float front = uForm * 2.1 - 0.15 - position.y;
          vLight = (1.0 - smoothstep(-0.02, 0.1, front)) * (0.25 + 0.75 * t);
          vec4 view = modelViewMatrix * vec4(place, 1.0);
          gl_PointSize = uSize * (0.6 + drift.w * 0.9) / -view.z;
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: /* glsl */ `
        varying float vLight;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.1, d) * vLight;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vec3(0.92, 0.72, 0.55) * a * 0.55, a);
        }`,
    }),
  );
  cloud.frustumCulled = false;
  return { statue, cloud, form, clock };
}
