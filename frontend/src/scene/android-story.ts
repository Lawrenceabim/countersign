/**
 * The timeline of the second scene: what an AI system is made of.
 *
 * 0 the closed head · 1 it opens and its parts get names · 2 nobody knows which data it used
 */
import { between, cameraAt, type Shot } from "./camera";

/** The parts that a register entry names, in the order of their labels. */
export const PARTS = ["What it is used for", "Who built it", "The model", "The data"] as const;
/** The part that nobody can account for in the last chapter. */
export const UNKNOWN_PART = 3;

const SHOTS: readonly Shot[] = [
  { eye: [0.55, 1.24, 2.15], target: [0, 1.06, 0], aside: 0 },
  { eye: [1.75, 1.36, 2.05], target: [0.03, 1.16, 0.05], aside: 0.02 },
  { eye: [1.3, 1.62, 1.9], target: [0.02, 1.2, 0.04], aside: 0.02 },
];
export const shotAt = (time: number) => cameraAt(SHOTS, time);

/** The hall lights up while the scene scrolls into view. */
export const lightAt = (time: number) => between(-0.9, -0.1, time);
/** 0 is closed, 1 is taken apart. */
export const openAt = (time: number) => between(0.2, 0.85, time);
/** 0 is known, 1 is missing. */
export const unknownAt = (time: number) => between(1.3, 1.8, time);

export function labelShown(index: number, time: number): number {
  const named = between(0.7 + index * 0.05, 0.85 + index * 0.05, time);
  return index === UNKNOWN_PART ? named : named * (1 - between(1.2, 1.45, time));
}
