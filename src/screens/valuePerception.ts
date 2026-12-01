/** Patch selection, immediate feedback, and repetition for Value Perception. */
import type { AppState, ListFilterState } from "../app/state";
import { srgbWithLightness, type Srgb } from "../geometry/oklab";
import {
  getAutoExercise,
  type ValueExerciseDefinition,
} from "../practice/catalog";
import {
  createValueTrial,
  VALUE_DIFFICULTIES,
  VALUE_GRAY_STEPS,
  type ValueDifficulty,
} from "../practice/valuePerception";
import {
  VALUE_GROUPING_SIZE,
  type ValueGroupingTrial,
} from "../practice/valueGrouping";
import {
  actionButton,
  exerciseHeader,
  exerciseToolbar,
  formatSignedValue,
  pageShell,
  resultStat,
} from "../render/components";
import { h, s } from "../render/h";
import { feedbackBandClass, feedbackHueForError } from "../scoring/bands";
import {
  scoreValueComparison,
  scoreValueGrouping,
  scoreValueMatching,
  scoreValueOrdering,
} from "../scoring/valuePerception";
import { startActivePracticeTimer } from "../storage/activePracticeTimer";
import { recordCurriculumCompletion } from "../storage/curriculumStats";
import {
  getStoredProgress,
  updateStoredProgress,
  valueComparisonBucket,
  valueMatchingTotals,
  type ProgressStore,
} from "../storage/progress";
import { getSettings } from "../storage/settings";

const PATCH_NAMES = ["A", "B", "C", "D"];

export function mountValuePerceptionScreen(
  root: HTMLElement,
  exercise: ValueExerciseDefinition,
  source: "direct" | "auto" | "curriculum",
  onNavigate: (next: AppState) => void,
  listState?: ListFilterState,
): () => void {
  let trial = createValueTrial(exercise.id);
  let complete = false;
  let order: number[] = [];
  const selectedRegions = new Set<number>();
  let regionButtons: SVGGElement[] = [];
  let choices: {
    button: HTMLButtonElement;
    note: HTMLElement;
    label: string;
  }[] = [];
  let timer: number | undefined;
  let animation: number | undefined;
  let deadline = 0;
  let remaining = 0;
  const settings = getSettings();
  const stopActiveTimer = startActivePracticeTimer(exercise.id, root);

  const prompt = h("p", { class: "exercise-prompt" }, [
    trial.kind === "comparison"
      ? "Select the lighter patch."
      : trial.kind === "matching"
        ? "Select the gray closest in lightness to the target."
        : trial.kind === "grouping"
          ? "Select every region that shares the reference’s lightness, then commit."
          : "Select all four patches from lightest to darkest. Select a ranked patch again to remove it.",
  ]);
  const pause = actionButton("Pause", togglePause);
  pause.classList.add("auto-repeat-action");
  const again = actionButton("Again", reset);
  const autoNext = actionButton("Auto Next", () => {
    const { exercise: next } = getAutoExercise(getStoredProgress());
    onNavigate({
      screen: "exercise",
      exerciseId: next.id,
      source: "auto",
      listState,
    });
  });
  const back = actionButton(
    source === "curriculum" ? "Back to Curriculum" : "Back to List",
    () =>
      onNavigate(
        source === "curriculum"
          ? { screen: "list", homeView: "curriculum" }
          : { screen: "list", listState },
      ),
  );
  const field = h("div", { class: "value-field" });
  const commit = actionButton("Commit", commitGrouping);
  commit.classList.add("value-grouping-commit");
  const matchingTargets = h("div", { class: "value-choices" });
  const feedback = h("p", {
    class: "feedback-banner",
    dataset: { testid: "value-feedback" },
  });
  feedback.setAttribute("role", "status");
  const summary = h("div", { class: "result-summary" });
  const statsBody = h("div", { class: "value-stats-body" });
  const stats = h("details", {}, [
    h("summary", {}, ["Practice statistics"]),
    statsBody,
  ]);
  stats.hidden = trial.kind === "ordering" || trial.kind === "grouping";
  const stage = h("section", { class: "exercise-stage value-stage" }, [
    exerciseToolbar(prompt, pause, again, autoNext, back),
    field,
    commit,
    feedback,
    summary,
    stats,
  ]);
  renderTrial();
  renderStatistics(getStoredProgress());
  root.append(pageShell(exerciseHeader(exercise, source), stage));
  document.documentElement.classList.add("value-page");

  return () => {
    document.documentElement.classList.remove("value-page");
    clearCountdown();
    stopActiveTimer();
  };

  function renderTrial(): void {
    for (const element of [again, autoNext, pause, feedback, summary]) {
      element.hidden = true;
    }
    feedback.textContent = "";
    summary.replaceChildren();
    commit.hidden = trial.kind !== "grouping";
    if (trial.kind === "grouping") {
      field.replaceChildren(groupingField(trial));
      return;
    }
    const matching = trial.kind === "matching";
    const patches =
      trial.kind === "matching" ? VALUE_GRAY_STEPS : trial.patches;
    choices = patches.map(({ rgb }, index) => {
      const label = matching
        ? `Gray step ${index + 1}`
        : `Patch ${PATCH_NAMES[index]}`;
      const note = h("span", { class: "value-choice-note" });
      const button = h(
        "button",
        {
          type: "button",
          class: "value-choice",
          on: { click: () => select(index) },
        },
        [
          swatch(rgb),
          h("span", {}, [matching ? String(index + 1) : PATCH_NAMES[index]]),
          note,
        ],
      );
      button.setAttribute("aria-label", label);
      if (trial.kind === "ordering")
        button.setAttribute("aria-pressed", "false");
      return { button, note, label };
    });
    const row = h(
      "div",
      { class: matching ? "value-choices value-scale" : "value-choices" },
      choices.map(({ button }) => button),
    );
    row.setAttribute("role", "group");
    row.setAttribute(
      "aria-label",
      matching ? "Neutral grayscale, darkest to lightest" : "Patches",
    );
    field.replaceChildren();
    if (trial.kind === "matching") {
      matchingTargets.replaceChildren(
        labeledSwatch(trial.target.rgb, "Target"),
      );
      field.append(matchingTargets);
    }
    field.append(row);
  }

  function select(index: number): void {
    if (complete || trial.kind === "grouping") return;
    if (trial.kind === "comparison") {
      const result = scoreValueComparison(trial, index);
      annotateChoice(
        result.correct,
        index === result.correct ? "Lighter · Your pick" : "Lighter",
      );
      if (index !== result.correct) annotateChoice(index, "Your pick");
      const difference = `${(100 * result.difference).toFixed(1)} OKLab L points`;
      const difficulty = difficultyLabel(trial.difficulty);
      finish(
        result.score,
        0,
        `${result.score === 100 ? "Correct" : "Incorrect"} · Patch ${PATCH_NAMES[result.correct]} is lighter · Difference ${difference} · ${difficulty}.`,
        [
          resultStat("Lighter patch", PATCH_NAMES[result.correct]),
          resultStat("Lightness gap", difference),
          resultStat("Difficulty", difficulty),
        ],
        trial.difficulty,
      );
      return;
    }
    if (trial.kind === "matching") {
      const result = scoreValueMatching(trial, index);
      annotateChoice(
        result.correct,
        index === result.correct ? "Match · Your pick" : "Match",
      );
      if (index !== result.correct) {
        annotateChoice(index, "Your pick");
        const color = srgbWithLightness(
          trial.target.rgb,
          VALUE_GRAY_STEPS[index].lightness,
        );
        matchingTargets.append(labeledSwatch(color, "Your choice in color"));
      }
      const direction = stepDirection(result.errorSteps);
      const error = `${formatSignedValue(result.errorSteps)} steps${direction ? ` (${direction})` : ""}`;
      finish(
        result.score,
        result.errorSteps,
        `Closest gray ${result.correct + 1} · Your choice ${index + 1} · Error ${error}.`,
        [
          resultStat("Closest gray", String(result.correct + 1)),
          resultStat("Your choice", String(index + 1)),
          resultStat("Error", error),
        ],
      );
      return;
    }

    order = order.includes(index)
      ? order.filter((patch) => patch !== index)
      : [...order, index];
    if (order.length < choices.length) {
      choices.forEach(({ button }, patch) => {
        const rank = order.indexOf(patch) + 1;
        button.setAttribute("aria-pressed", String(rank > 0));
        annotateChoice(patch, rank > 0 ? `Rank ${rank}` : "");
      });
      return;
    }

    const result = scoreValueOrdering(trial, order);
    result.correctOrder.forEach((patch, rank) => {
      annotateChoice(
        patch,
        `Yours ${order.indexOf(patch) + 1} · Correct ${rank + 1}`,
      );
    });
    const correctOrder = result.correctOrder
      .map((patch) => PATCH_NAMES[patch])
      .join(" → ");
    const pairErrors = `${result.incorrectPairs} of ${result.pairCount}`;
    finish(
      result.score,
      0,
      `Correct order ${correctOrder} · Incorrect pairs ${pairErrors}.`,
      [
        resultStat("Lightest to darkest", correctOrder),
        resultStat("Incorrect pairs", pairErrors),
      ],
    );
  }

  function annotateChoice(index: number, text: string): void {
    const { button, note, label } = choices[index];
    note.textContent = text;
    button.setAttribute("aria-label", text ? `${label}, ${text}` : label);
  }

  function groupingField(grouping: ValueGroupingTrial): SVGSVGElement {
    const size = VALUE_GROUPING_SIZE;
    regionButtons = grouping.regions.map(({ points, center, color }, index) => {
      const reference = index === grouping.reference;
      const polygon = s("polygon", {
        fill: `rgb(${color.join(", ")})`,
        points: points.map(({ x, y }) => `${x},${y}`).join(" "),
      });
      const marker = s("text", {
        x: center.x,
        y: center.y,
        class: "value-region-marker",
        "aria-hidden": "true",
      });
      marker.textContent = reference ? "REF" : "";
      const group = s(
        "g",
        {
          class: reference ? "value-region" : "value-region is-selectable",
          role: reference ? "img" : "button",
          "aria-label": reference ? "Reference region" : `Region ${index + 1}`,
          tabindex: reference ? undefined : "0",
          "aria-pressed": reference ? undefined : "false",
        },
        [polygon, marker],
      );
      if (!reference) {
        const toggle = () => {
          if (complete) return;
          if (selectedRegions.has(index)) selectedRegions.delete(index);
          else selectedRegions.add(index);
          const selected = selectedRegions.has(index);
          group.setAttribute("aria-pressed", String(selected));
          marker.textContent = selected ? "✓" : "";
        };
        group.addEventListener("click", toggle);
        group.addEventListener("keydown", (event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          if (!event.repeat) toggle();
        });
      }
      return group;
    });
    return s(
      "svg",
      {
        class: "value-grouping-field",
        viewBox: `0 0 ${size} ${size}`,
        role: "group",
        "aria-label": "Value grouping field",
      },
      regionButtons,
    );
  }

  function commitGrouping(): void {
    if (complete || trial.kind !== "grouping") return;
    const result = scoreValueGrouping(trial, selectedRegions);
    const { reference, regions } = trial;
    regions.forEach(({ gray, matches }, index) => {
      const group = regionButtons[index];
      group
        .querySelector("polygon")!
        .setAttribute("fill", `rgb(${gray.join(", ")})`);
      if (index === reference) return;
      const selected = selectedRegions.has(index);
      const label = matches
        ? selected
          ? "Found"
          : "Missed"
        : selected
          ? "Extra"
          : "";
      group.querySelector("text")!.textContent = label;
      group.setAttribute(
        "aria-label",
        `Region ${index + 1}${label ? `, ${label}` : ""}`,
      );
      group.setAttribute("aria-disabled", "true");
      group.removeAttribute("aria-pressed");
      group.removeAttribute("tabindex");
      group.classList.remove("is-selectable");
    });
    finish(
      result.score,
      0,
      `Found ${result.found} · Missed ${result.missed} · Extra ${result.extra}.`,
      [
        resultStat("Found", String(result.found)),
        resultStat("Missed", String(result.missed)),
        resultStat("Extra", String(result.extra)),
      ],
    );
    commit.hidden = true;
  }

  function finish(
    score: number,
    signedError: number,
    headline: string,
    details: HTMLElement[],
    difficulty?: ValueDifficulty,
  ): void {
    complete = true;
    const previous = getStoredProgress().aggregates[exercise.id];
    const progress = updateStoredProgress(
      exercise.id,
      score,
      signedError,
      difficulty ? { valueDifficulty: difficulty } : undefined,
    );
    const aggregate = progress.aggregates[exercise.id];
    if (aggregate)
      recordCurriculumCompletion(exercise.id, aggregate.ema, previous?.ema);
    renderStatistics(progress);

    const error = 100 - score;
    for (const element of [feedback, summary]) {
      element.dataset.tone = feedbackBandClass(error);
      element.style.setProperty(
        "--result-accent",
        `hsl(${feedbackHueForError(error)} 55% 42%)`,
      );
    }
    feedback.hidden = !settings.showResultString;
    feedback.textContent = `Score ${score.toFixed(1)} · ${headline}`;
    summary.hidden = !settings.showScoreBoxes;
    summary.replaceChildren(resultStat("Score", score.toFixed(1)), ...details);
    again.hidden = autoNext.hidden = false;
    if (
      document.activeElement === commit ||
      choices.some(({ button }) => button === document.activeElement)
    )
      again.focus();
    for (const { button } of choices) {
      button.disabled = true;
      button.removeAttribute("aria-pressed");
    }
    if (settings.autoRepeatDelayMs !== null)
      startCountdown(settings.autoRepeatDelayMs);
  }

  function renderStatistics(progress: ProgressStore): void {
    if (trial.kind === "comparison") {
      statsBody.replaceChildren(
        ...VALUE_DIFFICULTIES.map((difficulty) => {
          const bucket = valueComparisonBucket(
            progress,
            exercise.id,
            difficulty,
          );
          const accuracy = bucket
            ? `${Math.round((100 * bucket.correct) / bucket.attempts)}% (${bucket.correct}/${bucket.attempts})`
            : "No attempts";
          return h("p", {}, [`${difficultyLabel(difficulty)}: ${accuracy}`]);
        }),
      );
    } else if (trial.kind === "matching") {
      const totals = valueMatchingTotals(progress);
      if (!totals) {
        statsBody.textContent = "No attempts";
        return;
      }
      const bias = totals.signedSteps / totals.attempts;
      const direction = stepDirection(Math.round(bias * 10) / 10);
      statsBody.replaceChildren(
        h("p", {}, [
          `Mean absolute error: ${(totals.absoluteSteps / totals.attempts).toFixed(1)} steps`,
        ]),
        h("p", {}, [
          `Mean signed error: ${formatSignedValue(bias)} steps${direction ? ` (${direction})` : ""}`,
        ]),
        h("p", {}, [`Attempts: ${totals.attempts}`]),
      );
    }
  }

  function reset(): void {
    const restoreFocus =
      document.activeElement === again ||
      document.activeElement === pause ||
      document.activeElement === autoNext;
    clearCountdown();
    trial = createValueTrial(exercise.id);
    complete = false;
    order = [];
    selectedRegions.clear();
    renderTrial();
    if (restoreFocus) {
      if (trial.kind === "grouping")
        regionButtons
          .find((button) => button.hasAttribute("tabindex"))
          ?.focus();
      else choices[0].button.focus();
    }
  }

  function startCountdown(duration: number): void {
    deadline = performance.now() + duration;
    timer = window.setTimeout(reset, duration);
    pause.hidden = false;
    pause.textContent = "Pause";
    pause.classList.add("is-running");
    const tick = () => {
      const ratio = Math.max(0, (deadline - performance.now()) / duration);
      pause.style.setProperty("--timer-progress", String(ratio));
      if (ratio > 0) animation = window.requestAnimationFrame(tick);
    };
    tick();
  }

  function togglePause(): void {
    if (timer === undefined) {
      startCountdown(Math.max(remaining, 250));
    } else {
      remaining = deadline - performance.now();
      clearCountdown();
      pause.textContent = "Resume";
    }
  }

  function clearCountdown(): void {
    window.clearTimeout(timer);
    if (animation !== undefined) window.cancelAnimationFrame(animation);
    timer = animation = undefined;
    pause.classList.remove("is-running");
  }
}

function labeledSwatch(rgb: Srgb, label: string): HTMLElement {
  return h("div", { class: "value-target" }, [
    swatch(rgb),
    h("span", {}, [label]),
  ]);
}

function swatch([r, g, b]: Srgb): SVGSVGElement {
  return s(
    "svg",
    { class: "value-swatch", viewBox: "0 0 1 1", "aria-hidden": "true" },
    [s("rect", { width: 1, height: 1, fill: `rgb(${r}, ${g}, ${b})` })],
  );
}

function stepDirection(error: number): string {
  return error > 0 ? "too light" : error < 0 ? "too dark" : "";
}

function difficultyLabel(difficulty: ValueDifficulty): string {
  return difficulty[0].toUpperCase() + difficulty.slice(1);
}
