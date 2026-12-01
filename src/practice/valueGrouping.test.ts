/** Region-size and lightness guarantees for value grouping. */
import { expect, it } from "vitest";
import { srgbLightness } from "../geometry/oklab";
import { createValueGroupingTrial, VALUE_GROUPING_SIZE } from "./valueGrouping";
import { scoreValueGrouping } from "../scoring/valuePerception";

it.each([
  {
    layout: "irregular",
    sizes: [6, 7, 8, 9],
    vertices: 4,
    radius: 44,
    minMatches: 3,
  },
  { layout: "dense", sizes: [16], vertices: 4, radius: 42, minMatches: 5 },
  { layout: "triangles", sizes: [10], vertices: 3, radius: 39, minMatches: 3 },
] as const)(
  "$layout keeps the regions large, covers the square, and splits the target group",
  ({ layout, sizes, vertices, radius, minMatches }) => {
    let state = 4829;
    const random = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 2 ** 32;
    };
    const counts = new Set<number>();
    for (let trial = 0; trial < 150; trial++) {
      const { reference, regions } = createValueGroupingTrial(random, layout);
      counts.add(regions.length);
      let area = 0;
      const target = srgbLightness(regions[reference].color);
      const matches = regions.filter((region) => region.matches);
      const distractors = regions.filter((region) => !region.matches);
      expect(matches.length).toBeGreaterThanOrEqual(minMatches);
      expect(matches.length).toBeLessThanOrEqual(minMatches + 1);
      expect(regions[reference].matches).toBe(true);
      for (const { points, center, color, gray, matches } of regions) {
        expect(points).toHaveLength(vertices);
        for (let i = 0; i < points.length; i++) {
          const a = points[i];
          const b = points[(i + 1) % points.length];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const distance =
            (dx * (center.y - a.y) - dy * (center.x - a.x)) /
            Math.hypot(dx, dy);
          expect(distance).toBeGreaterThan(radius);
          area += (a.x * b.y - b.x * a.y) / 2;
        }
        const gap = Math.abs(srgbLightness(color) - target);
        if (matches) {
          expect(gray).toEqual(regions[reference].gray);
          expect(gap).toBeLessThan(0.005);
        } else {
          expect(gap).toBeGreaterThan(0.05);
        }
      }
      expect(area).toBeCloseTo(VALUE_GROUPING_SIZE ** 2);
      expect(
        distractors.some(({ color }) => srgbLightness(color) > target),
      ).toBe(true);
      expect(
        distractors.some(({ color }) => srgbLightness(color) < target),
      ).toBe(true);
      const sharedVertices = matches
        .filter((region) => region !== regions[reference])
        .map(
          (region) =>
            region.points.filter(({ x, y }) =>
              regions[reference].points.some(
                (point) => point.x === x && point.y === y,
              ),
            ).length,
        );
      expect(sharedVertices).toContain(2);
      expect(sharedVertices).toContain(0);
    }
    expect([...counts].sort()).toEqual(sizes);
  },
);

it("scores found matches against all matches and extra selections", () => {
  const trial = createValueGroupingTrial(() => 0.1);
  const matches = trial.regions.flatMap((region, index) =>
    region.matches && index !== trial.reference ? [index] : [],
  );
  const extra = trial.regions.findIndex((region) => !region.matches);
  expect(scoreValueGrouping(trial, new Set(matches))).toEqual({
    found: 2,
    missed: 0,
    extra: 0,
    score: 100,
  });
  expect(scoreValueGrouping(trial, new Set())).toEqual({
    found: 0,
    missed: 2,
    extra: 0,
    score: 0,
  });
  expect(
    scoreValueGrouping(trial, new Set([trial.reference, matches[0], extra])),
  ).toEqual({
    found: 1,
    missed: 1,
    extra: 1,
    score: 100 / 3,
  });
});

it("varies triangular mesh placement and region area while keeping the fallback tappable", () => {
  let state = 12731;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const layouts = new Set<string>();
  for (let i = 0; i < 30; i++) {
    const { regions } = createValueGroupingTrial(random, "triangles");
    layouts.add(JSON.stringify(regions.map(({ points }) => points)));
    const areas = regions.map(
      ({ points: [a, b, c] }) =>
        ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2,
    );
    expect(Math.max(...areas) / Math.min(...areas)).toBeGreaterThan(1.25);
  }
  expect(layouts.size).toBe(30);

  const fallback = createValueGroupingTrial(() => 0, "triangles");
  for (const { points, center } of fallback.regions) {
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      expect(
        (dx * (center.y - a.y) - dy * (center.x - a.x)) / Math.hypot(dx, dy),
      ).toBeGreaterThanOrEqual(39);
    }
  }
});
