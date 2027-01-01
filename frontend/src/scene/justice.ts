import * as THREE from "three";
import { between } from "./camera";
import { figure } from "./figure";
import file from "./justice.bin?url";
import { documents, PAN_FLOOR, plinth, SHEET, scales, sword } from "./props";
import { readSculpture } from "./sculpture";
import { createStage, load, type Mount, type Scene } from "./stage";
import {
  changeAt,
  documentAt,
  PORTRAIT,
  PORTRAIT_TIME,
  STALE_DOCUMENT,
  shotAt,
  systemAt,
  tiltAt,
} from "./story";
import { aiSystem } from "./system";

/** Where the two hands close. `sculpture/export.py` prints these. */
const RAISED_HAND = new THREE.Vector3(0.3669, 1.6535, 0.2754);
const SWORD_HAND = new THREE.Vector3(-0.2969, 0.9221, 0.2933);
const SWORD_AXIS = new THREE.Vector3(-0.0145, 0.9329, 0.3597).normalize();
const FORMING_SECONDS = 4.2;

/**
 * Lady Justice weighs an AI system against the evidence for it.
 * Rejects if the browser has no WebGL or the statue can't be loaded.
 */
export async function mountJustice({ canvas, labels, signal, portrait }: Mount): Promise<Scene> {
  const stage = createStage({ canvas, labels });
  const { scene, stuff, small } = stage;
  const sculpture = await load(stage, file, signal, readSculpture);

  const person = figure(sculpture, small ? 14000 : 34000);
  scene.add(plinth(stuff), person.statue, person.cloud);

  const held = scales(stuff.brass);
  held.group.position.copy(RAISED_HAND);
  held.group.rotation.y = 0.32; // like the handle in the hand, and the inner pan hangs in front of the robe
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

  const cloudUniforms = (person.cloud.material as THREE.ShaderMaterial).uniforms;
  let forming = portrait ? FORMING_SECONDS : 0;
  let tilt = portrait ? tiltAt(PORTRAIT_TIME) : 0;
  let speed = 0;

  return stage.direct({
    shotAt: portrait ? () => PORTRAIT : shotAt,
    portrait,
    resize(height) {
      if (cloudUniforms.uSize) cloudUniforms.uSize.value = height * 0.0105;
    },
    update({ time: scrolled, dt, clock, still, push }) {
      const time = portrait ? PORTRAIT_TIME : scrolled;
      // Someone who scrolls before the statue has formed should not wait for it.
      forming = still ? FORMING_SECONDS : forming + dt * (1 + 3 * Math.min(1, time * 2));
      const formed = Math.min(1, forming / FORMING_SECONDS);
      if (cloudUniforms.uGather) cloudUniforms.uGather.value = between(0, 0.55, formed);
      person.form.value = between(0.38, 1, formed);
      person.clock.value = clock;
      person.cloud.visible = formed < 1;
      stage.power(between(0.25, 0.95, formed), between(0, 0.7, formed));
      for (const prop of props) prop.visible = formed > 0.86;

      // A damped spring, so that the scales swing before they settle.
      const goal = tiltAt(time);
      const step = Math.min(dt, 1 / 30);
      // However fast the mouse is, the pans never hit her.
      if (portrait) speed = Math.min(1.5, Math.max(-1.5, speed + push));
      speed += ((goal - tilt) * 30 - speed * 3.2) * step;
      tilt = still ? goal : tilt + speed * step;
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
    },
  });
}
