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
  const { shapes, reference, neighbor, remoteMatch } =
    layout === "triangles"
      ? triangularLayout(random)
      : bandLayout(random, layout === "dense");
  const matches = new Set([reference, neighbor, remoteMatch]);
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

function bandLayout(random: () => number, dense: boolean) {
  const size = VALUE_GROUPING_SIZE;
  const bandCount = dense ? 4 : 3;
  const jitter = dense ? 10 : 28;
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
    const count = dense ? 4 : random() < 0.5 ? 2 : 3;
    // Keep the cuts near equal spacing at each end to prevent narrow regions.
    const cuts = [[0, 0]];
    const cutJitter = dense ? 10 : 24;
    for (let i = 1; i < count; i++) {
      const x = (size * i) / count;
      cuts.push([
        x + (random() - 0.5) * cutJitter,
        x + (random() - 0.5) * cutJitter,
      ]);
    }
    cuts.push([size, size]);
    return cuts.slice(0, -1).map(([topLeft, bottomLeft], index) => {
      const [topRight, bottomRight] = cuts[index + 1];
      const corners = [
        pointOnBoundary(topLeft, top),
        pointOnBoundary(topRight, top),
        pointOnBoundary(bottomRight, bottom),
        pointOnBoundary(bottomLeft, bottom),
      ];
      return rotate
        ? corners.map(({ x, y }) => ({ x: size - y, y: x }))
        : corners;
    });
  });
  const firstBand = bands[0].length;
  const lastBand = bandCount - 1;
  const lastBandStart = bands
    .slice(0, lastBand)
    .reduce((sum, band) => sum + band.length, 0);
  const referenceBand = random() < 0.5 ? 0 : lastBand;
  const referenceColumn = Math.floor(random() * bands[referenceBand].length);
  const neighbor = referenceColumn === 0 ? 1 : referenceColumn - 1;
  const referenceStart = referenceBand === 0 ? 0 : lastBandStart;
  const reference = referenceStart + referenceColumn;
  const remoteMatch =
    referenceBand === 0
      ? lastBandStart + Math.floor(random() * bands[lastBand].length)
      : Math.floor(random() * firstBand);
  return {
    shapes: bands.flat(),
    reference,
    neighbor: referenceStart + neighbor,
    remoteMatch,
  };
}

function triangularLayout(random: () => number) {
  const size = VALUE_GROUPING_SIZE;
  const boundaryPosition = () => size * (0.32 + 0.36 * random());
  let shapes: Point[][] = [];
  // Two interior vertices connect to opposite boundary chains. Reject cuts
  // that cannot fit a 78-unit tap circle even at the narrowest viewport.
  for (let attempt = 0; attempt < 96; attempt++) {
    const candidate = triangleMesh(
      boundaryPosition(),
      boundaryPosition(),
      boundaryPosition(),
      boundaryPosition(),
      {
        x: size * (0.25 + 0.12 * random()),
        y: size * (0.32 + 0.36 * random()),
      },
      {
        x: size * (0.63 + 0.12 * random()),
        y: size * (0.32 + 0.36 * random()),
      },
    );
    if (candidate.every((triangle) => triangleInradius(triangle) >= 39)) {
      shapes = candidate;
      break;
    }
  }
  if (shapes.length === 0) {
    // A wide, asymmetric mesh keeps generation finite for any random source.
    shapes = triangleMesh(
      195,
      205,
      202,
      198,
      { x: 120, y: 195 },
      { x: 280, y: 205 },
    );
  }
  const turns = Math.floor(random() * 4);
  for (let turn = 0; turn < turns; turn++) {
    shapes = shapes.map((triangle) =>
      triangle.map(({ x, y }) => ({ x: size - y, y: x })),
    );
  }

  // The two bridge triangles touch both interior vertices. A boundary
  // triangle can have both an edge-neighbor and a completely separated match.
  const reference = Math.floor(random() * (shapes.length - 2));
  const neighbors: number[] = [];
  const separated: number[] = [];
  shapes.forEach((triangle, index) => {
    const shared = triangle.filter(({ x, y }) =>
      shapes[reference].some((point) => point.x === x && point.y === y),
    ).length;
    if (shared === 2) neighbors.push(index);
    if (shared === 0) separated.push(index);
  });
  return {
    shapes,
    reference,
    neighbor: neighbors[Math.floor(random() * neighbors.length)],
    remoteMatch: separated[Math.floor(random() * separated.length)],
  };
}

function triangleMesh(
  top: number,
  right: number,
  bottom: number,
  left: number,
  interiorLeft: Point,
  interiorRight: Point,
): Point[][] {
  const size = VALUE_GROUPING_SIZE;
  const boundary = [
    { x: top, y: 0 },
    { x: size, y: 0 },
    { x: size, y: right },
    { x: size, y: size },
    { x: bottom, y: size },
    { x: 0, y: size },
    { x: 0, y: left },
    { x: 0, y: 0 },
  ];
  return [
    ...boundary.map((point, index) => [
      point,
      boundary[(index + 1) % boundary.length],
      index < 4 ? interiorRight : interiorLeft,
    ]),
    [boundary[0], interiorRight, interiorLeft],
    [boundary[4], interiorLeft, interiorRight],
  ];
}

function triangleInradius([a, b, c]: Point[]): number {
  const twiceArea = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  return (
    twiceArea /
    (distanceBetween(a, b) + distanceBetween(b, c) + distanceBetween(c, a))
  );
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
