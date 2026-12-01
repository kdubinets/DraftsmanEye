/** Scores for comparison, matching, and lightest-to-darkest ordering. */
import type { ValueGroupingTrial } from "../practice/valueGrouping";
import {
  VALUE_GRAY_STEPS,
  type ValueComparisonTrial,
  type ValueMatchingTrial,
  type ValueOrderingTrial,
} from "../practice/valuePerception";

export function scoreValueComparison(
  trial: ValueComparisonTrial,
  selected: number,
) {
  if (selected !== 0 && selected !== 1) {
    throw new RangeError("Choose one of the two comparison patches.");
  }
  const difference = trial.patches[0].lightness - trial.patches[1].lightness;
  if (difference === 0)
    throw new RangeError("Comparison patches must differ in lightness.");
  const correct = difference > 0 ? 0 : 1;
  return {
    correct,
    difference: Math.abs(difference),
    score: selected === correct ? 100 : 0,
  };
}

export function scoreValueMatching(
  trial: ValueMatchingTrial,
  selected: number,
) {
  const lastStep = VALUE_GRAY_STEPS.length - 1;
  if (!Number.isInteger(selected) || selected < 0 || selected > lastStep) {
    throw new RangeError("Choose a step on the neutral scale.");
  }
  let correct = 0;
  for (let i = 1; i <= lastStep; i++) {
    const midpoint =
      (VALUE_GRAY_STEPS[i - 1].lightness + VALUE_GRAY_STEPS[i].lightness) / 2;
    if (trial.target.lightness <= midpoint) break;
    correct = i;
  }
  const errorSteps = selected - correct;
  return {
    correct,
    errorSteps,
    score: 100 * (1 - Math.abs(errorSteps) / lastStep),
  };
}

export function scoreValueOrdering(
  trial: ValueOrderingTrial,
  selected: readonly number[],
) {
  const count = trial.patches.length;
  if (
    count !== 4 ||
    selected.length !== count ||
    !trial.patches.every((_, index) => selected.includes(index))
  ) {
    throw new RangeError("Order every patch once.");
  }
  const correctOrder = trial.patches
    .map((_, index) => index)
    .sort((a, b) => trial.patches[b].lightness - trial.patches[a].lightness);
  let incorrectPairs = 0;
  for (let i = 0; i < count; i++) {
    for (let j = i + 1; j < count; j++) {
      if (
        trial.patches[selected[i]].lightness <
        trial.patches[selected[j]].lightness
      ) {
        incorrectPairs++;
      }
    }
  }
  const pairCount = (count * (count - 1)) / 2;
  return {
    correctOrder,
    incorrectPairs,
    pairCount,
    score: (100 * (pairCount - incorrectPairs)) / pairCount,
  };
}

export function scoreValueGrouping(
  trial: ValueGroupingTrial,
  selected: ReadonlySet<number>,
) {
  let found = 0;
  let missed = 0;
  let extra = 0;
  trial.regions.forEach((region, index) => {
    if (index === trial.reference) return;
    if (region.matches) {
      if (selected.has(index)) found++;
      else missed++;
    } else if (selected.has(index)) {
      extra++;
    }
  });
  return {
    found,
    missed,
    extra,
    score: (100 * found) / (found + missed + extra),
  };
}
