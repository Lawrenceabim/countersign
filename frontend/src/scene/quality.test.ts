import { describe, expect, it } from "vitest";
import { type Level, levels, Quality } from "./quality";

/** Draws for a while. `cost` says how long a frame takes at a level. */
function run(quality: Quality, seconds: number, cost: (level: Level, frame: number) => number) {
  let changes = 0;
  let frame = 0;
  for (let time = 0; time < seconds; ) {
    const took = cost(quality.level, frame++);
    time += took;
    if (quality.measure(took)) changes++;
  }
  return changes;
}
const pixels = (level: Level) => level.ratio ** 2 * (level.glow ? 1.3 : 1);

describe("Quality", () => {
  it("never plans to draw more softly than the page, on any screen", () => {
    for (const screen of [1, 1.25, 1.5, 2, 3])
      for (const small of [true, false])
        for (const { ratio } of levels(screen, small)) expect(ratio).toBeGreaterThanOrEqual(1);
  });

  it("keeps full quality on a quick computer, also after hiccups while it loads", () => {
    const quality = new Quality(1.5, false);
    expect(run(quality, 60, (_, frame) => (frame < 4 ? 0.2 : 1 / 60))).toBe(0);
  });

  it("goes down only as far as it has to", () => {
    const quality = new Quality(2, false);
    run(quality, 60, (level) => Math.max(1 / 60, pixels(level) * 0.008));
    expect(quality.level).toEqual({ ratio: 1.5, glow: false });
  });

  it("comes back to full quality when fewer pixels don't help", () => {
    const quality = new Quality(1.5, false);
    run(quality, 60, () => 1 / 30);
    expect(quality.level).toEqual({ ratio: 1.5, glow: true });
  });

  it("recovers after the computer was busy with something else", () => {
    const quality = new Quality(1.5, false);
    run(quality, 2.5, () => 1 / 30);
    expect(quality.level.glow).toBe(false);
    run(quality, 60, () => 1 / 60);
    expect(quality.level).toEqual({ ratio: 1.5, glow: true });
  });

  it("does not go up and down for ever", () => {
    const quality = new Quality(2, false);
    const changes = run(quality, 600, (level) => Math.max(1 / 60, pixels(level) * 0.008));
    expect(changes).toBeLessThanOrEqual(5);
  });

  it("draws softly only where the picture would hardly move", () => {
    const quality = new Quality(1, false);
    run(quality, 60, (level) => pixels(level) * 0.08);
    expect(quality.level.ratio).toBe(0.75);
  });
});
