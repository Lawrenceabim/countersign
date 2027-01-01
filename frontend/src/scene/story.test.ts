import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { distanceFor } from "./camera";
import { readSculpture } from "./sculpture";
import { DOCUMENTS, documentAt, LAST_CHAPTER, shotAt, tiltAt } from "./story";

describe("the story", () => {
  it("starts level, tips under the AI system and settles when the evidence is there", () => {
    expect(tiltAt(0)).toBe(0);
    expect(tiltAt(1)).toBeGreaterThan(0.15);
    expect(tiltAt(2)).toBe(0);
    expect(tiltAt(3)).toBe(0);
  });

  it("tips again when the model changes", () => {
    expect(tiltAt(LAST_CHAPTER)).toBeGreaterThan(0.1);
  });

  it("adds the documents one after another, all of them by chapter 2", () => {
    const halfway = Array.from({ length: DOCUMENTS }, (_, i) => documentAt(i, 1.5));
    expect(halfway).toEqual([...halfway].sort((a, b) => b - a));
    expect(documentAt(0, 1)).toBe(0);
    expect(documentAt(DOCUMENTS - 1, 2)).toBe(1);
  });

  it("moves the camera without jumps, also when scrolled past either end", () => {
    expect(shotAt(-1)).toEqual(shotAt(0));
    expect(shotAt(99)).toEqual(shotAt(LAST_CHAPTER));
    for (let time = 0; time < LAST_CHAPTER; time += 0.01) {
      const [a, b] = [shotAt(time).eye, shotAt(time + 0.01).eye];
      expect(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])).toBeLessThan(0.1);
    }
  });
});

describe("the sculpture file", () => {
  const file = readFileSync("src/scene/justice.bin");
  const data = new Uint8Array(file).buffer;

  it("holds a standing figure whose triangles use existing points", () => {
    const { position, index, light, part } = readSculpture(data);
    const count = position.length / 3;
    expect(light.length).toBe(count);
    expect(part.length).toBe(count);
    expect(index.reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(count);
    const heights = position.filter((_, i) => i % 3 === 1);
    expect(heights.reduce((a, b) => Math.max(a, b), 0)).toBeCloseTo(1.7, 1);
  });

  it("refuses something that is not a sculpture", () => {
    expect(() => readSculpture(new ArrayBuffer(64))).toThrow("sculpture");
  });
});

describe("the distance of the camera", () => {
  it("leaves room for the words in an almost square window, and changes nothing in a wide one", () => {
    expect(distanceFor(1.78, true, 0.75)).toBe(1);
    expect(distanceFor(1.3, true, 0.75)).toBeGreaterThan(1.2);
  });

  it("keeps the raised hand in view when the words are below", () => {
    for (const aspect of [0.46, 0.7, 1.3]) {
      expect(distanceFor(aspect, false, 0.75)).toBeGreaterThanOrEqual(1.3);
    }
  });
});
