/** The scale's movement, kept apart from the drawing so that it can be tested. */

export const DOCUMENTS = 5;
/** Tilt in radians when the AI system has no evidence on the other side. */
export const UNBALANCED = 0.24;
const SECONDS_BETWEEN = 0.55;
const FALL_SECONDS = 0.7;
const START_DELAY = 0.9;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** How far a document has fallen: 0 has not started, 1 lies on the pan. */
export function documentProgress(index: number, seconds: number): number {
  const t = clamp((seconds - START_DELAY - index * SECONDS_BETWEEN) / FALL_SECONDS);
  return t * t;
}

/** Where the beam wants to be. Each document that lands takes off an equal share. */
export function targetTilt(seconds: number): number {
  let landed = 0;
  for (let i = 0; i < DOCUMENTS; i++) if (documentProgress(i, seconds) === 1) landed++;
  return UNBALANCED * (1 - landed / DOCUMENTS);
}

export type Swing = { angle: number; speed: number };

/** One step of a damped spring, so that the beam swings a little before it rests. */
export function swing(state: Swing, target: number, dt: number): Swing {
  const step = Math.min(dt, 1 / 30);
  const speed = state.speed + ((target - state.angle) * 26 - state.speed * 3.4) * step;
  return { angle: state.angle + speed * step, speed };
}
