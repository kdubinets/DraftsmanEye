/** Generates irregular value-grouping compositions with wide, tappable regions. */
import {
  neutralSrgb,
  oklchToSrgb,
  srgbLightness,
  type Srgb,
} from "../geometry/oklab";
import { distanceBetween, type Point } from "../geometry/primitives";

export type ValueGroupingLayout = "irregular" | "dense" | "triangles";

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
  layout: ValueGroupingLayout = "irregular",
): ValueGroupingTrial {
  const size = VALUE_GROUPING_SIZE;
  const bandCount = layout === "dense" ? 4 : 3;
  const jitter = layout === "irregular" ? 28 : 10;
  const boundaries = [[0, 0]];
  for (let i = 1; i < bandCount; i++) {
    const y = (size * i) / bandCount;
    boundaries.push([
      y + (random() - 0.5) * jitter,
      y + (random() - 0.5) * jitter,
    ]);
  }
  boundaries.push([size, size]);
  const rotate = random() < 0.5;
  const bands = boundaries.slice(0, -1).map((top, band) => {
    const bottom = boundaries[band + 1];
    const count =
      layout === "dense"
        ? 4
        : layout === "triangles"
          ? 2
          : random() < 0.5
            ? 2
            : 3;
    // Keep the cuts near equal spacing at each end to prevent narrow regions.
    const cuts = [[0, 0]];
    const cutJitter = layout === "irregular" ? 24 : 10;
    for (let i = 1; i < count; i++) {
      const x = (size * i) / count;
      cuts.push([
        x + (random() - 0.5) * cutJitter,
        x + (random() - 0.5) * cutJitter,
      ]);
    }
    cuts.push([size, size]);
    return cuts.slice(0, -1).flatMap(([topLeft, bottomLeft], index) => {
      const [topRight, bottomRight] = cuts[index + 1];
      const corners = [
        pointOnBoundary(topLeft, top),
        pointOnBoundary(topRight, top),
        pointOnBoundary(bottomRight, bottom),
        pointOnBoundary(bottomLeft, bottom),
      ];
      const points = rotate
        ? corners.map(({ x, y }) => ({ x: size - y, y: x }))
        : corners;
      if (layout !== "triangles") return [points];
      const [a, b, c, d] = points;
      return random() < 0.5
        ? [
            [a, b, c],
            [a, c, d],
          ]
        : [
            [a, b, d],
            [b, c, d],
          ];
    });
  });
  const firstBand = bands[0].length;
  const lastBand = bandCount - 1;
  const lastBandStart = bands
    .slice(0, lastBand)
    .reduce((sum, band) => sum + band.length, 0);
  const referenceBand = random() < 0.5 ? 0 : lastBand;
  const referenceColumn = Math.floor(random() * bands[referenceBand].length);
  // In the triangular layout, consecutive pairs share the diagonal.
  const neighbor =
    layout === "triangles"
      ? referenceColumn ^ 1
      : referenceColumn === 0
        ? 1
        : referenceColumn - 1;
  const referenceStart = referenceBand === 0 ? 0 : lastBandStart;
  const reference = referenceStart + referenceColumn;
  const remoteMatch =
    referenceBand === 0
      ? lastBandStart + Math.floor(random() * bands[lastBand].length)
      : Math.floor(random() * firstBand);
  const matches = new Set([reference, referenceStart + neighbor, remoteMatch]);
  const shapes = bands.flat();
  const distractors = shapes
    .map((_, index) => index)
    .filter((index) => !matches.has(index));
  const extraMatches =
    (layout === "dense" ? 2 : 0) + Number(shapes.length >= 7 && random() < 0.5);
  for (let i = 0; i < extraMatches; i++) {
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
    const center =
      points.length === 3
        ? triangleIncenter(points)
        : {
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

// The incenter leaves equal room to each edge for the label and tap.
function triangleIncenter([a, b, c]: Point[]): Point {
  const oppositeA = distanceBetween(b, c);
  const oppositeB = distanceBetween(c, a);
  const oppositeC = distanceBetween(a, b);
  const perimeter = oppositeA + oppositeB + oppositeC;
  return {
    x: (oppositeA * a.x + oppositeB * b.x + oppositeC * c.x) / perimeter,
    y: (oppositeA * a.y + oppositeB * b.y + oppositeC * c.y) / perimeter,
  };
}
