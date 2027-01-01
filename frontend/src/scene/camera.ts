/** Easing and camera moves that every story uses. One screen of scrolling is one chapter. */
type Vec3 = readonly [number, number, number];
/** `aside` moves the picture away from the words on a wide screen. */
export type Shot = { eye: Vec3; target: Vec3; aside: number };

const clamp = (value: number) => Math.min(1, Math.max(0, value));

export function between(from: number, to: number, value: number): number {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
}

const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** The camera rests on each chapter and moves in the space between two of them. */
export function cameraAt(shots: readonly Shot[], time: number): Shot {
  const last = shots.length - 1;
  const t = Math.min(last, Math.max(0, time));
  const from = Math.min(last - 1, Math.floor(t));
  const a = shots[from] as Shot;
  const b = shots[from + 1] as Shot;
  const move = between(0.12, 0.88, t - from);
  return {
    eye: mix(a.eye, b.eye, move),
    target: mix(a.target, b.target, move),
    aside: a.aside + (b.aside - a.aside) * move,
  };
}

/**
 * How many times further away the camera stands, so that the whole picture fits.
 * With the words beside it, an almost square window is too narrow for both. With the words below,
 * the picture moves up and needs room for that.
 */
export function distanceFor(aspect: number, beside: boolean, retreat: number): number {
  if (beside) return Math.max(1, 1.6 / aspect);
  return Math.max(1.3, 1 + (1 - aspect) * retreat);
}
