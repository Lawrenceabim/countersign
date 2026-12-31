/**
 * Decides how finely to draw, from how long the frames take.
 *
 * It gives up the glow and extra pixels before the picture gets softer than the page around it.
 * Fewer pixels help only when drawing is what takes the time. A battery saver that allows 30
 * frames a second doesn't care, so then the best picture comes back.
 */
export type Level = { ratio: number; glow: boolean };

const WINDOW = 1; // seconds
const ENOUGH = 12; // frames
const SLOW = 1 / 45;
const FAST = 1 / 55;
const STUCK = 1 / 20;
/** This many fast windows in a row, about ten seconds, allow one attempt to go up again. */
const PATIENCE = 10;

export function levels(devicePixelRatio: number, small: boolean): Level[] {
  const full = Math.min(devicePixelRatio, small ? 1.75 : 2);
  const list = [{ ratio: full, glow: true }];
  if (!small) list.push({ ratio: full, glow: false });
  if (full > 1.3) list.push({ ratio: (full + 1) / 2, glow: false });
  if (full > 1) list.push({ ratio: 1, glow: false });
  return list;
}

export class Quality {
  private at = 0;
  private times: number[] = [];
  private passed = 0;
  private atFull = 0;
  private quiet = 0;
  private climbs = 1;
  private settled = false;
  private readonly list: Level[];

  constructor(devicePixelRatio: number, small: boolean) {
    this.list = levels(devicePixelRatio, small);
  }

  get level(): Level {
    return this.list[this.at] as Level;
  }

  /** Call it after a pause, because the time before it says nothing. */
  restart() {
    this.times = [];
    this.passed = 0;
  }

  /** Takes the length of one frame. Returns whether the level has changed. */
  measure(seconds: number): boolean {
    if (this.settled || seconds <= 0) return false;
    this.times.push(seconds);
    this.passed += seconds;
    if (this.passed < WINDOW || this.times.length < ENOUGH) return false;
    // The middle one, so that a few hiccups while something loads don't count.
    const usual = this.times.sort((a, b) => a - b)[this.times.length >> 1] as number;
    this.restart();
    const before = this.at;
    const last = this.list.length - 1;
    if (this.at === 0) this.atFull = usual;

    if (usual > SLOW) {
      this.quiet = 0;
      if (this.at < last) this.at++;
      else this.settle(usual);
    } else if (this.at > 0 && usual < FAST && this.climbs > 0) {
      this.quiet++;
      if (this.quiet >= PATIENCE) {
        this.quiet = 0;
        this.climbs--;
        this.at = 0;
      }
    }
    return this.at !== before;
  }

  /** The lowest level is still slow. */
  private settle(usual: number) {
    this.settled = true;
    if (usual > this.atFull * 0.85) {
      // Nothing was gained. Unless it hardly moves at all, a sharp picture is worth more.
      if (usual < STUCK) this.at = 0;
    } else if (usual > STUCK) {
      this.list.push({ ratio: 0.75, glow: false });
      this.at = this.list.length - 1;
    }
  }
}
