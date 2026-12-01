/** Generates irregular value-grouping compositions with wide, tappable regions. */
import {
  neutralSrgb,
  oklchToSrgb,
  srgbLightness,
  type Srgb,
} from "../geometry/oklab";
import type { Point } from "../geometry/primitives";

export const VALUE_GROUPING_SIZE = 400;

export type ValueRegion = {
  points: readonly Point[];
  center: Point;
  color: Srgb;
  gray: Srgb;
  matches: boolean;
};

export type ValueGroupingTrial = {
  kind: "grouping";
  regions: ValueRegion[];
  reference: number;
};

export function createValueGroupingTrial(
  random: () => number,
): ValueGroupingTrial {
  const size = VALUE_GROUPING_SIZE;
  const boundaries = [
    [0, 0],
    [size / 3 + (random() - 0.5) * 28, size / 3 + (random() - 0.5) * 28],
    [
      (2 * size) / 3 + (random() - 0.5) * 28,
      (2 * size) / 3 + (random() - 0.5) * 28,
    ],
    [size, size],
  ];
  const rotate = random() < 0.5;
  const bands = boundaries.slice(0, -1).map((top, band) => {
    const bottom = boundaries[band + 1];
    const count = random() < 0.5 ? 2 : 3;
    // Keep the cuts near equal spacing at each end. This bounds widths and
    // heights even when two neighboring cuts lean toward each other.
    const cuts = [[0, 0]];
    for (let i = 1; i < count; i++) {
      const x = (size * i) / count;
      cuts.push([x + (random() - 0.5) * 24, x + (random() - 0.5) * 24]);
    }
    cuts.push([size, size]);
    return cuts.slice(0, -1).map(([topLeft, bottomLeft], index) => {
      const [topRight, bottomRight] = cuts[index + 1];
      const points = [
        pointOnBoundary(topLeft, top),
        pointOnBoundary(topRight, top),
        pointOnBoundary(bottomRight, bottom),
        pointOnBoundary(bottomLeft, bottom),
      ];
      return rotate
        ? points.map(({ x, y }) => ({ x: size - y, y: x }))
        : points;
    });
  });
  const firstBand = bands[0].length;
  const lastBandStart = firstBand + bands[1].length;
  const referenceBand = random() < 0.5 ? 0 : 2;
  const referenceColumn = Math.floor(random() * bands[referenceBand].length);
  const neighbor = referenceColumn === 0 ? 1 : referenceColumn - 1;
  const referenceStart = referenceBand === 0 ? 0 : lastBandStart;
  const reference = referenceStart + referenceColumn;
  const remoteMatch =
    referenceBand === 0
      ? lastBandStart + Math.floor(random() * bands[2].length)
      : Math.floor(random() * firstBand);
  const matches = new Set([reference, referenceStart + neighbor, remoteMatch]);
  const shapes = bands.flat();
  const distractors = shapes
    .map((_, index) => index)
    .filter((index) => !matches.has(index));
  if (shapes.length >= 7 && random() < 0.5) {
    matches.add(
      distractors.splice(Math.floor(random() * distractors.length), 1)[0],
    );
  }
  const lighter = random() < 0.5 ? 0 : 1;
  const lightness = 0.4 + random() * 0.25;
  const matchedGray = neutralSrgb(lightness);

  const regions = shapes.map((points, index): ValueRegion => {
    const match = matches.has(index);
    const direction = distractors.indexOf(index) % 2 === lighter ? 1 : -1;
    const value = match
      ? lightness
      : lightness + direction * (0.055 + random() * 0.09);
    const color = oklchToSrgb(
      value,
      0.045 + random() * 0.085,
      random() * 2 * Math.PI,
    );
    const center = {
      x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
      y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
    };
    return {
      points,
      center,
      color,
      gray: match ? matchedGray : neutralSrgb(srgbLightness(color)),
      matches: match,
    };
  });

  return { kind: "grouping", regions, reference };
}

function pointOnBoundary(x: number, [start, end]: number[]): Point {
  return { x, y: start + ((end - start) * x) / VALUE_GROUPING_SIZE };
}
