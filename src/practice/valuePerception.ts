/** Value Perception trial generation and the neutral reference scale. */
import {
  neutralSrgb,
  oklchToSrgb,
  srgbLightness,
  type Srgb,
} from "../geometry/oklab";

import {
  createValueGroupingTrial,
  type ValueGroupingTrial,
} from "./valueGrouping";

export type ValueExerciseId =
  | "value-comparison-grayscale"
  | "value-comparison-color"
  | "value-matching"
  | "value-ordering"
  | "value-grouping"
  | "value-grouping-16"
  | "value-grouping-triangles";

export const VALUE_DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type ValueDifficulty = (typeof VALUE_DIFFICULTIES)[number];

const COMPARISON_GAPS: Record<ValueDifficulty, readonly [number, number]> = {
  easy: [0.09, 0.14],
  medium: [0.047, 0.072],
  hard: [0.018, 0.032],
};
const MIN_LIGHTNESS = 0.22;
const MAX_LIGHTNESS = 0.86;
const STEP_SIZE = (MAX_LIGHTNESS - MIN_LIGHTNESS) / 8;

export type ValuePatch = {
  rgb: Srgb;
  lightness: number;
};

export const VALUE_GRAY_STEPS = Array.from({ length: 9 }, (_, index) =>
  patch(neutralSrgb(MIN_LIGHTNESS + index * STEP_SIZE)),
);

export type ValueComparisonTrial = {
  kind: "comparison";
  patches: readonly [ValuePatch, ValuePatch];
  difficulty: ValueDifficulty;
};

export type ValueMatchingTrial = {
  kind: "matching";
  target: ValuePatch;
};

export type ValueOrderingTrial = {
  kind: "ordering";
  patches: readonly ValuePatch[];
};

export type ValueTrial =
  | ValueComparisonTrial
  | ValueMatchingTrial
  | ValueOrderingTrial
  | ValueGroupingTrial;

/** The injected random source follows the Math.random contract, [0, 1). */
export function createValueTrial(
  exerciseId: ValueExerciseId,
  random: () => number = Math.random,
): ValueTrial {
  if (exerciseId === "value-grouping") return createValueGroupingTrial(random);
  if (exerciseId === "value-grouping-16")
    return createValueGroupingTrial(random, "dense");
  if (exerciseId === "value-grouping-triangles")
    return createValueGroupingTrial(random, "triangles");

  if (exerciseId === "value-matching") {
    // Equal exposure to each step, with jitter inside its nearest-gray interval.
    const step = Math.floor(random() * VALUE_GRAY_STEPS.length);
    const lightness =
      MIN_LIGHTNESS + (step + (random() - 0.5) * 0.6) * STEP_SIZE;
    return { kind: "matching", target: coloredPatch(lightness, random) };
  }

  if (exerciseId === "value-ordering") {
    const spacing = 0.035 + random() * 0.095;
    const offsets = [0];
    for (let i = 1; i < 4; i++) {
      offsets.push(offsets[i - 1] + spacing * (0.8 + random() * 0.4));
    }
    const base =
      MIN_LIGHTNESS + random() * (MAX_LIGHTNESS - MIN_LIGHTNESS - offsets[3]);
    const patches = offsets.map((offset) =>
      coloredPatch(base + offset, random),
    );
    for (let i = patches.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [patches[i], patches[j]] = [patches[j], patches[i]];
    }
    return { kind: "ordering", patches };
  }

  const difficulty =
    VALUE_DIFFICULTIES[Math.floor(random() * VALUE_DIFFICULTIES.length)];
  const [minGap, maxGap] = COMPARISON_GAPS[difficulty];
  const gap = minGap + random() * (maxGap - minGap);
  const base = MIN_LIGHTNESS + random() * (MAX_LIGHTNESS - MIN_LIGHTNESS - gap);
  const [darker, lighter] = [base, base + gap].map((lightness) =>
    exerciseId === "value-comparison-grayscale"
      ? patch(neutralSrgb(lightness))
      : coloredPatch(lightness, random),
  );
  return {
    kind: "comparison",
    patches: random() < 0.5 ? [darker, lighter] : [lighter, darker],
    difficulty,
  };
}

function coloredPatch(lightness: number, random: () => number): ValuePatch {
  return patch(
    oklchToSrgb(lightness, 0.055 + random() * 0.055, random() * Math.PI * 2),
  );
}

function patch(rgb: Srgb): ValuePatch {
  // Score the rounded sRGB swatch that is actually sent to the browser.
  return { rgb, lightness: srgbLightness(rgb) };
}
