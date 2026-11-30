/** Reference colors and gamut-mapping checks for OKLab lightness. */
import { describe, expect, it } from "vitest";
import {
  neutralSrgb,
  oklchToSrgb,
  srgbLightness,
  srgbWithLightness,
  type Srgb,
} from "./oklab";

describe("OKLab lightness", () => {
  it("recolors the displayed hue at lighter and darker gray steps", () => {
    const hue = (29.234 * Math.PI) / 180;
    for (const lightness of [0.22, 0.86]) {
      const color = srgbWithLightness([255, 0, 0], lightness);
      expect(color).toEqual(oklchToSrgb(lightness, 0.257683, hue));
      expect(Math.abs(srgbLightness(color) - lightness)).toBeLessThan(0.003);
    }
  });
  it.each<[Srgb, number]>([
    [[0, 0, 0], 0],
    [[255, 255, 255], 1],
    [[255, 0, 0], 0.627955],
    [[0, 255, 0], 0.86644],
    [[0, 0, 255], 0.452014],
    [[128, 128, 128], 0.599871],
  ])("converts sRGB %j to lightness %f", (rgb, lightness) => {
    expect(srgbLightness(rgb)).toBeCloseTo(lightness, 6);
  });

  it("encodes perceptually spaced neutrals with the sRGB transfer curve", () => {
    expect(neutralSrgb(0)).toEqual([0, 0, 0]);
    expect(neutralSrgb(0.5)).toEqual([99, 99, 99]);
    expect(neutralSrgb(1)).toEqual([255, 255, 255]);
  });

  it("round-trips an sRGB primary and preserves lightness when reducing excess chroma", () => {
    expect(oklchToSrgb(0.627955, 0.257683, (29.234 * Math.PI) / 180)).toEqual([
      255, 0, 0,
    ]);
    for (const lightness of [0.2, 0.5, 0.9]) {
      for (let hue = 0; hue < Math.PI * 2; hue += 0.5) {
        const color = oklchToSrgb(lightness, 0.4, hue);
        for (const channel of color) {
          expect(
            Number.isInteger(channel) && channel >= 0 && channel <= 255,
          ).toBe(true);
        }
        expect(new Set(color).size).toBeGreaterThan(1);
        expect(Math.abs(srgbLightness(color) - lightness)).toBeLessThan(0.004);
      }
    }
  });
});
