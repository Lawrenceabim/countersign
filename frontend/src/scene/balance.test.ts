import { describe, expect, it } from "vitest";
import { DOCUMENTS, documentProgress, swing, targetTilt, UNBALANCED } from "./balance";

describe("the balance", () => {
  it("starts tilted towards the AI system and ends level", () => {
    expect(targetTilt(0)).toBe(UNBALANCED);
    expect(targetTilt(60)).toBe(0);
  });

  it("drops the documents one after another", () => {
    const seconds = 1.8;
    const progress = Array.from({ length: DOCUMENTS }, (_, i) => documentProgress(i, seconds));
    expect(progress).toEqual([...progress].sort((a, b) => b - a));
    expect(progress[0]).toBe(1);
    expect(progress.at(-1)).toBe(0);
  });

  it("comes to rest, also after a long pause between frames", () => {
    let state = { angle: UNBALANCED, speed: 0 };
    state = swing(state, 0, 30);
    for (let i = 0; i < 600; i++) state = swing(state, 0, 1 / 60);
    expect(Math.abs(state.angle)).toBeLessThan(0.001);
  });
});
