import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as android from "./android-story";
import * as risk from "./risk-story";
import { readSculpture } from "./sculpture";

const TIMES = Array.from({ length: 401 }, (_, i) => i / 100 - 1);

describe("the android", () => {
  it("is closed at first and open when its parts get names", () => {
    expect(android.openAt(0)).toBe(0);
    expect(android.openAt(1)).toBe(1);
    android.PARTS.forEach((_, i) => {
      expect(android.labelShown(i, 0)).toBe(0);
      expect(android.labelShown(i, 1)).toBe(1);
    });
  });

  it("keeps only the name of the missing part in the last chapter", () => {
    const shown = android.PARTS.map((_, i) => android.labelShown(i, 2));
    expect(shown).toEqual(android.PARTS.map((_, i) => (i === android.UNKNOWN_PART ? 1 : 0)));
    expect(android.unknownAt(2)).toBe(1);
  });

  it("has a file with all six parts", () => {
    const { part, index } = readSculpture(
      new Uint8Array(readFileSync("src/scene/android.bin")).buffer,
    );
    expect([...new Set(part)]).toEqual([0, 1, 2, 3, 4, 5]);
    expect(index.reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(part.length);
  });
});

describe("the risks", () => {
  const above = (time: number) =>
    risk.RISKS.filter((_, i) => risk.peakAt(i, time) > risk.LIMIT).length;

  it("rise above the limit, go below it with safeguards, and one comes back", () => {
    expect(above(-1)).toBe(0);
    expect(above(1)).toBe(risk.RISKS.length);
    expect(above(2)).toBe(0);
    expect(above(3)).toBe(1);
    expect(risk.peakAt(risk.RETURNING, 3)).toBeGreaterThan(risk.LIMIT);
  });

  it("never sink below the ground", () => {
    for (const time of TIMES)
      risk.RISKS.forEach((_, i) => {
        expect(risk.peakAt(i, time)).toBeGreaterThanOrEqual(0);
      });
  });
});
