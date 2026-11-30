/** OKLab lightness and gamut-safe conversion for sRGB stimuli. */

export type Srgb = readonly [red: number, green: number, blue: number];

function linearize(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function encode(linear: number): number {
  const value =
    linear <= 0.0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055;
  return Math.round(255 * value);
}

// Linear sRGB matrices from https://bottosson.github.io/posts/oklab/
function srgbToOklab([red, green, blue]: Srgb) {
  const r = linearize(red);
  const g = linearize(green);
  const b = linearize(blue);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    lightness: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

export function srgbLightness(rgb: Srgb): number {
  return srgbToOklab(rgb).lightness;
}

/** Adjust lightness at the displayed hue, retaining as much chroma as sRGB allows. */
export function srgbWithLightness(rgb: Srgb, lightness: number): Srgb {
  const { a, b } = srgbToOklab(rgb);
  return oklchToSrgb(lightness, Math.hypot(a, b), Math.atan2(b, a));
}

/** Convert a neutral with OKLab lightness in [0, 1] to 8-bit sRGB. */
export function neutralSrgb(lightness: number): Srgb {
  const channel = encode(lightness ** 3);
  return [channel, channel, channel];
}

/** Convert OKLCh to 8-bit sRGB, reducing chroma at fixed lightness and hue as needed. */
export function oklchToSrgb(
  lightness: number,
  chroma: number,
  hueRadians: number,
): Srgb {
  const hueA = Math.cos(hueRadians);
  const hueB = Math.sin(hueRadians);
  function linearRgbAt(chroma: number): Srgb {
    const a = chroma * hueA;
    const b = chroma * hueB;
    const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
  }

  const requested = linearRgbAt(chroma);
  const inGamut = (rgb: Srgb) =>
    rgb.every((channel) => channel >= 0 && channel <= 1);
  if (inGamut(requested)) {
    const [r, g, b] = requested;
    return [encode(r), encode(g), encode(b)];
  }

  let low = 0;
  let high = chroma;
  // Channel clipping would change the very lightness the drills ask users to judge.
  for (let i = 0; i < 16; i++) {
    const mid = (low + high) / 2;
    if (inGamut(linearRgbAt(mid))) low = mid;
    else high = mid;
  }
  const [r, g, b] = linearRgbAt(low);
  return [encode(r), encode(g), encode(b)];
}
