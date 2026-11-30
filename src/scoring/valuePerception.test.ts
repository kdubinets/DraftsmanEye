/** Value Perception scoring, signed errors, and invalid answers. */
import { describe, expect, it } from "vitest";
import { neutralSrgb } from "../geometry/oklab";
import {
  VALUE_GRAY_STEPS,
  type ValueComparisonTrial,
  type ValueOrderingTrial,
} from "../practice/valuePerception";
import {
  scoreValueComparison,
  scoreValueMatching,
  scoreValueOrdering,
} from "./valuePerception";

const comparison: ValueComparisonTrial = {
  kind: "comparison",
  difficulty: "easy",
  patches: [
    { rgb: neutralSrgb(0.4), lightness: 0.4 },
    { rgb: neutralSrgb(0.5), lightness: 0.5 },
  ],
};
const ordering: ValueOrderingTrial = {
  kind: "ordering",
  patches: [0.6, 0.4, 0.8, 0.2].map((lightness) => ({
    rgb: neutralSrgb(lightness),
    lightness,
  })),
};

describe("Value Perception scoring", () => {
  it("awards full credit only for the lighter patch", () => {
    expect(scoreValueComparison(comparison, 1)).toMatchObject({
      correct: 1,
      score: 100,
    });
    const incorrect = scoreValueComparison(comparison, 0);
    expect(incorrect.score).toBe(0);
    expect(incorrect.difference).toBeCloseTo(0.1);
    expect(() => scoreValueComparison(comparison, 2)).toThrow(RangeError);
  });

  it("scores matching by signed steps and supports both end steps", () => {
    const matching = { kind: "matching", target: VALUE_GRAY_STEPS[5] } as const;
    expect(scoreValueMatching(matching, 5)).toEqual({
      correct: 5,
      errorSteps: 0,
      score: 100,
    });
    expect(scoreValueMatching(matching, 6)).toEqual({
      correct: 5,
      errorSteps: 1,
      score: 87.5,
    });
    expect(scoreValueMatching(matching, 3)).toEqual({
      correct: 5,
      errorSteps: -2,
      score: 75,
    });
    expect(
      scoreValueMatching({ kind: "matching", target: VALUE_GRAY_STEPS[0] }, 8),
    ).toEqual({ correct: 0, errorSteps: 8, score: 0 });
    for (const invalid of [-1, 0.5, 9, NaN]) {
      expect(() => scoreValueMatching(matching, invalid)).toThrow(RangeError);
    }
  });

  it("chooses the darker step at an exact midpoint and the nearer step on either side", () => {
    const midpoint =
      (VALUE_GRAY_STEPS[3].lightness + VALUE_GRAY_STEPS[4].lightness) / 2;
    for (const [lightness, correct] of [
      [midpoint - 0.001, 3],
      [midpoint, 3],
      [midpoint + 0.001, 4],
    ]) {
      const target = { rgb: neutralSrgb(lightness), lightness };
      expect(scoreValueMatching({ kind: "matching", target }, 0).correct).toBe(
        correct,
      );
    }
  });

  it("scores each correctly ordered pair and rejects incomplete or duplicate orders", () => {
    const correctOrder = [2, 0, 1, 3];
    expect(scoreValueOrdering(ordering, correctOrder)).toEqual({
      correctOrder,
      incorrectPairs: 0,
      pairCount: 6,
      score: 100,
    });
    const swapped = scoreValueOrdering(ordering, [2, 1, 0, 3]);
    expect(swapped.incorrectPairs).toBe(1);
    expect(swapped.score).toBeCloseTo((100 * 5) / 6);
    expect(scoreValueOrdering(ordering, [3, 1, 0, 2])).toMatchObject({
      incorrectPairs: 6,
      score: 0,
    });
    for (const invalid of [
      [2, 0, 1],
      [2, 0, 1, 1],
      [2, 0, 1, 4],
    ]) {
      expect(() => scoreValueOrdering(ordering, invalid)).toThrow(RangeError);
    }
  });
});
