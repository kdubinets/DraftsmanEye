/** Determinism, lightness spacing, and sRGB constraints for generated trials. */
import { describe, expect, it } from "vitest";
import { srgbLightness } from "../geometry/oklab";
import {
  createValueTrial,
  VALUE_GRAY_STEPS,
  type ValueDifficulty,
} from "./valuePerception";

function seededRandom(): () => number {
  let state = 123456789;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

describe("Value Perception trials", () => {
  it("provides nine neutral steps spaced approximately 0.08 apart in OKLab", () => {
    expect(VALUE_GRAY_STEPS).toHaveLength(9);
    for (const [index, { rgb, lightness }] of VALUE_GRAY_STEPS.entries()) {
      expect(new Set(rgb).size).toBe(1);
      expect(Math.abs(lightness - (0.22 + 0.08 * index))).toBeLessThan(0.003);
    }
  });

  it.each(["value-comparison-grayscale", "value-comparison-color"] as const)(
    "varies gap and position independently for %s",
    (id) => {
      const random = seededRandom();
      expect(createValueTrial(id, random)).toEqual(
        createValueTrial(id, seededRandom()),
      );
      const bounds: Record<ValueDifficulty, [number, number]> = {
        easy: [0.086, 0.144],
        medium: [0.043, 0.076],
        hard: [0.014, 0.036],
      };
      const outcomes = new Set<string>();
      for (let i = 0; i < 180; i++) {
        const trial = createValueTrial(id, random);
        if (trial.kind !== "comparison")
          throw new Error("Expected comparison trial");
        const [left, right] = trial.patches;
        const gap = Math.abs(left.lightness - right.lightness);
        const [min, max] = bounds[trial.difficulty];
        expect(gap).toBeGreaterThanOrEqual(min);
        expect(gap).toBeLessThanOrEqual(max);
        outcomes.add(`${trial.difficulty}:${left.lightness > right.lightness}`);
        for (const patch of trial.patches) {
          expect(patch.lightness).toBe(srgbLightness(patch.rgb));
          expect(new Set(patch.rgb).size === 1).toBe(
            id === "value-comparison-grayscale",
          );
        }
      }
      expect(outcomes.size).toBe(6);
    },
  );

  it("generates colored matching targets throughout the scale, including its endpoints", () => {
    for (const [index, step] of VALUE_GRAY_STEPS.entries()) {
      for (const jitter of [0, 0.999999999]) {
        const values = [(index + 0.5) / 9, jitter, 0.99, 0.65];
        const trial = createValueTrial("value-matching", () => values.shift()!);
        if (trial.kind !== "matching")
          throw new Error("Expected matching trial");
        expect(Math.abs(trial.target.lightness - step.lightness)).toBeLessThan(
          0.03,
        );
        expect(new Set(trial.target.rgb).size).toBeGreaterThan(1);
      }
    }
  });

  it("varies ordering separation, avoids ties after rounding, and shuffles the positions", () => {
    const random = seededRandom();
    const positions = new Set<number>();
    const widths: number[] = [];
    for (let i = 0; i < 140; i++) {
      const trial = createValueTrial("value-ordering", random);
      if (trial.kind !== "ordering") throw new Error("Expected ordering trial");
      expect(trial.patches).toHaveLength(4);
      const lightness = trial.patches.map((patch) => patch.lightness);
      const sorted = [...lightness].sort((a, b) => a - b);
      positions.add(lightness.indexOf(sorted[3]));
      widths.push(sorted[3] - sorted[0]);
      for (let j = 1; j < sorted.length; j++) {
        expect(sorted[j] - sorted[j - 1]).toBeGreaterThan(0.023);
      }
      for (const { rgb } of trial.patches) {
        expect(new Set(rgb).size).toBeGreaterThan(1);
        expect(
          rgb.every(
            (value) => Number.isInteger(value) && value >= 0 && value <= 255,
          ),
        ).toBe(true);
      }
    }
    expect(positions.size).toBe(4);
    expect(Math.max(...widths) - Math.min(...widths)).toBeGreaterThan(0.25);
  });
});
