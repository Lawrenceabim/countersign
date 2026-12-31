/**
 * The timeline of the third scene: risks as a landscape.
 *
 * 0 the risks rise · 1 somebody sets a limit · 2 safeguards push them down · 3 one comes back
 */
import { between, cameraAt, type Shot } from "./camera";

type Risk = {
  name: string;
  /** Place on the table and width of the peak, in metres. */
  x: number;
  z: number;
  width: number;
  before: number;
  after: number;
};

/** Invented examples for a tool that sorts job applications. */
export const RISKS: readonly Risk[] = [
  {
    name: "Good people get rejected",
    x: 0.16,
    z: 0.2,
    width: 0.17,
    before: 0.62,
    after: 0.2,
  },
  { name: "Private data gets out", x: -0.6, z: 0.02, width: 0.15, before: 0.5, after: 0.17 },
  { name: "Nobody can explain a no", x: 0.55, z: -0.28, width: 0.14, before: 0.45, after: 0.19 },
  { name: "Staff stop checking", x: -0.26, z: -0.52, width: 0.16, before: 0.52, after: 0.16 },
];
/** The risk that comes back in the last chapter. */
export const RETURNING = 0;
/** The highest risk that the organisation accepts. */
export const LIMIT = 0.27;

const SHOTS: readonly Shot[] = [
  { eye: [-0.35, 1.35, 4], target: [0, 0.38, 0], aside: 0.03 },
  { eye: [0.25, 1.0, 4.2], target: [0, 0.4, 0], aside: 0.06 },
  { eye: [0.9, 1.75, 4.1], target: [0, 0.32, 0], aside: 0.06 },
  { eye: [0.75, 1.0, 3.6], target: [0.02, 0.4, 0], aside: 0.1 },
];
export const shotAt = (time: number) => cameraAt(SHOTS, time);

export const riseAt = (time: number) => between(-0.65, 0.15, time);
export const limitAt = (time: number) => between(0.35, 0.8, time);
/** 0 is a safeguard that hangs in the air, 1 has pushed its risk down. */
export const safeguardAt = (index: number, time: number) =>
  between(1.15 + index * 0.12, 1.5 + index * 0.12, time);
/** Time passes: a wave that starts in the middle and runs outwards. */
export const waveAt = (time: number) => between(2.1, 2.9, time);
export const returnAt = (time: number) => between(2.35, 2.85, time);

/** How high the peak of one risk stands. */
export function peakAt(index: number, time: number): number {
  const risk = RISKS[index] as Risk;
  const treated = risk.before + (risk.after - risk.before) * safeguardAt(index, time);
  const back = index === RETURNING ? (risk.before * 0.85 - risk.after) * returnAt(time) : 0;
  return (treated + back) * riseAt(time);
}

export function labelShown(index: number, time: number): number {
  const named = between(-0.4 + index * 0.06, -0.2 + index * 0.06, time);
  return index === RETURNING ? named : named * (1 - between(2.1, 2.35, time));
}
