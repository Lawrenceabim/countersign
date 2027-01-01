/**
 * The scene's timeline, kept apart from the drawing so that it can be tested.
 * One screen of scrolling is one chapter. Scrolling back runs time backwards.
 *
 * 0 the statue · 1 the AI system arrives · 2 evidence is added · 3 the signature · 4 the model changes
 */
import { between, cameraAt, type Shot } from "./camera";

export const LAST_CHAPTER = 4;
export const DOCUMENTS = 5;
/** The document that stops being true when the model changes. */
export const STALE_DOCUMENT = DOCUMENTS - 1;

/** Camera positions in metres. The figure is 1.6 m tall and stands at the origin. */
const SHOTS: readonly Shot[] = [
  { eye: [-0.5, 0.72, 4.5], target: [0.04, 0.88, 0], aside: 0 },
  { eye: [1.45, 1.22, 1.75], target: [0.58, 1.22, 0.12], aside: 0.125 },
  { eye: [-0.35, 1.52, 1.95], target: [0.13, 1.2, 0.32], aside: 0 },
  { eye: [-0.52, 1.5, 1.12], target: [0.0, 1.47, 0.06], aside: 0 },
  { eye: [1.3, 0.55, 3.5], target: [0.16, 1.03, 0.1], aside: 0 },
];

/** The sign-in page shows this one moment: all evidence is there and the scales are level. */
export const PORTRAIT: Shot = { eye: [-0.5, 1.15, 4.35], target: [0.1, 0.86, 0], aside: 0 };
export const PORTRAIT_TIME = 2;

export const shotAt = (time: number) => cameraAt(SHOTS, time);

/** 0 is scattered in the air, 1 is assembled in its pan. */
export const systemAt = (time: number) => between(0.25, 0.9, time);

/** 0 is the approved version of the model, 1 is the new one. */
export const changeAt = (time: number) => between(3.35, 3.85, time);

/** 0 is out of sight, 1 lies on the pan. */
export function documentAt(index: number, time: number): number {
  return between(1.15 + index * 0.13, 1.42 + index * 0.13, time);
}

/** The beam's angle: positive when the AI system weighs more than its evidence. */
export function tiltAt(time: number): number {
  let evidence = 0;
  for (let i = 0; i < DOCUMENTS; i++) evidence += documentAt(i, time) > 0.97 ? 1 : 0;
  const missing = 1 - evidence / DOCUMENTS;
  return 0.2 * systemAt(time) * missing + 0.13 * changeAt(time);
}
