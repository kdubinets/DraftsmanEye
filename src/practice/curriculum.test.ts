import { describe, expect, it } from "vitest";
import { EXERCISES } from "./catalog";
import {
  CURRICULUM_GROUPS,
  curriculumExerciseIds,
  validateCurriculumConfig,
} from "./curriculum";

describe("curriculum config", () => {
  it("references only implemented exercises", () => {
    expect(validateCurriculumConfig()).toEqual([]);
  });

  it("keeps the first curriculum slice explicit", () => {
    expect(CURRICULUM_GROUPS.map((group) => group.title)).toEqual([
      "Division",
      "Length",
      "Angle",
      "Value Perception",
      "Intersection",
      "Figure Representation",
      "Straight Lines",
      "Circle / Ellipse / Loopy Figures",
    ]);
  });

  it("groups figure representation from flat shapes to solids", () => {
    const group = CURRICULUM_GROUPS.find(
      (candidate) => candidate.id === "figure-representation",
    );
    expect(group?.stages?.map((stage) => stage.title)).toEqual([
      "Flat Shapes",
      "Solids",
      "Solids — 3-Point Perspective",
    ]);
    expect(group?.stages?.map((stage) => stage.exerciseIds)).toEqual([
      ["flat-triangle", "flat-quadrilateral", "flat-pentagon", "flat-hexagon"],
      [
        "solids-cube-2pt",
        "solids-box-2pt",
        "solids-triangular-prism-2pt",
        "solids-square-pyramid-2pt",
        "solids-triangular-pyramid-2pt",
      ],
      [
        "solids-cube-3pt",
        "solids-box-3pt",
        "solids-triangular-prism-3pt",
        "solids-square-pyramid-3pt",
        "solids-triangular-pyramid-3pt",
      ],
    ]);
  });

  it("orders straight-line drawing from freehand through trace to target", () => {
    const group = CURRICULUM_GROUPS.find(
      (candidate) => candidate.id === "straight-lines",
    );
    expect(group?.stages?.map((stage) => stage.title)).toEqual([
      "Freehand straight lines",
      "Trace straight lines",
      "Target drawing through 2 points",
    ]);
    expect(group?.stages?.map((stage) => stage.exerciseIds)).toEqual([
      ["freehand-straight-line"],
      ["trace-line"],
      ["target-line-two-points"],
    ]);
  });

  it("groups circle, ellipse, loops, and spirals into the requested progression", () => {
    const group = CURRICULUM_GROUPS.find(
      (candidate) => candidate.id === "circle-ellipse-loops",
    );
    expect(group?.stages?.map((stage) => stage.exerciseIds)).toEqual([
      ["freehand-circle", "freehand-ellipse", "loop-chain-freehand"],
      [
        "trace-circle",
        "trace-ellipse",
        "loop-chain-linear",
        "loop-chain-circular",
        "loop-chain-wedge",
        "trace-spiral-archimedean-right",
        "trace-spiral-archimedean-left",
        "trace-spiral-logarithmic-right",
        "trace-spiral-logarithmic-left",
        "trace-s-curve",
        "trace-compound-curve",
      ],
    ]);
  });

  it("does not include 1-shot variants", () => {
    expect(curriculumExerciseIds().some((id) => id.endsWith("-1-shot"))).toBe(
      false,
    );
  });

  it("uses known catalog ids", () => {
    const knownIds = new Set(EXERCISES.map((exercise) => exercise.id));
    expect(curriculumExerciseIds().every((id) => knownIds.has(id))).toBe(true);
  });
});
