import { splitArgs, splitTopLevel } from "./values";

const NAMED: Record<string, number> = {
  transparent: 0x00000000,
  black: 0x000000ff,
  white: 0xffffffff,
  red: 0xff0000ff,
  green: 0x008000ff,
  blue: 0x0000ffff,
  yellow: 0xffff00ff,
  orange: 0xffa500ff,
  purple: 0x800080ff,
  gray: 0x808080ff,
  grey: 0x808080ff,
  silver: 0xc0c0c0ff,
  pink: 0xffc0cbff,
  cyan: 0x00ffffff,
  aqua: 0x00ffffff,
  magenta: 0xff00ffff,
  fuchsia: 0xff00ffff,
  lime: 0x00ff00ff,
  navy: 0x000080ff,
  teal: 0x008080ff,
  maroon: 0x800000ff,
  olive: 0x808000ff,
};

type Rgba = [r: number, g: number, b: number, a: number];

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function pack([r, g, b, a]: Rgba): number {
  const byte = (value: number) => Math.round(clamp(value, 0, 255));
  return ((byte(r) << 24) | (byte(g) << 16) | (byte(b) << 8) | byte(a * 255)) >>> 0;
}

function unpack(color: number): Rgba {
  return [(color >>> 24) & 255, (color >>> 16) & 255, (color >>> 8) & 255, (color & 255) / 255];
}

function channel(text: string, scale: number): number | null {
  if (text === "none") return 0;
  const value = parseFloat(text);
  if (!Number.isFinite(value)) return null;
  return text.endsWith("%") ? (value / 100) * scale : value;
}

function alpha(text: string | undefined): number | null {
  if (text === undefined) return 1;
  const value = channel(text, 1);
  return value === null ? null : clamp(value, 0, 1);
}

/** Channels of a colour function, in either the comma or the space-and-slash syntax. */
function channels(body: string): { values: string[]; alpha: string | undefined } {
  const [main = "", slash] = body.split("/");
  const values = main.includes(",") ? splitArgs(main) : splitTopLevel(main.trim(), " ");
  if (slash !== undefined) return { values, alpha: slash.trim() };
  return values.length === 4 ? { values: values.slice(0, 3), alpha: values[3] } : { values, alpha: undefined };
}

function hex(text: string): number | null {
  const digits = text.slice(1);
  if (!/^[0-9a-f]+$/i.test(digits)) return null;
  const expand = (value: string) => value.replace(/./g, (digit) => digit + digit);
  const full =
    digits.length === 3
      ? expand(digits) + "ff"
      : digits.length === 4
        ? expand(digits)
        : digits.length === 6
          ? digits + "ff"
          : digits.length === 8
            ? digits
            : null;
  return full === null ? null : parseInt(full, 16) >>> 0;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

function oklabToRgb(l: number, a: number, b: number): [number, number, number] {
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  const gamma = (value: number) => (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055);
  return linear.map((value) => clamp(gamma(value), 0, 1) * 255) as [number, number, number];
}

function hue(text: string): number | null {
  const value = parseFloat(text);
  if (!Number.isFinite(value)) return text === "none" ? 0 : null;
  if (text.endsWith("turn")) return value * 360;
  if (text.endsWith("grad")) return (value * 360) / 400;
  if (text.endsWith("rad")) return (value * 180) / Math.PI;
  return value;
}

function functional(name: string, body: string): number | null {
  const { values, alpha: alphaText } = channels(body);
  const a = alpha(alphaText);
  if (values.length !== 3 || a === null) return null;
  const [x = "", y = "", z = ""] = values;
  if (name === "rgb" || name === "rgba") {
    const rgb = [channel(x, 255), channel(y, 255), channel(z, 255)];
    if (rgb.some((value) => value === null)) return null;
    return pack([rgb[0]!, rgb[1]!, rgb[2]!, a]);
  }
  if (name === "hsl" || name === "hsla") {
    const h = hue(x);
    const s = channel(y, 1);
    const l = channel(z, 1);
    if (h === null || s === null || l === null) return null;
    // hsl() saturation and lightness are percentages; bare numbers in the modern syntax mean the same.
    const scale = (value: number, text: string) => (text.endsWith("%") ? value : value / 100);
    return pack([...hslToRgb(((h % 360) + 360) % 360, scale(s, y), scale(l, z)), a]);
  }
  if (name === "oklab" || name === "oklch") {
    const l = channel(x, 1);
    if (l === null) return null;
    if (name === "oklab") {
      const a2 = channel(y, 0.4);
      const b2 = channel(z, 0.4);
      if (a2 === null || b2 === null) return null;
      return pack([...oklabToRgb(l, a2, b2), a]);
    }
    const c = channel(y, 0.4);
    const h = hue(z);
    if (c === null || h === null) return null;
    const radians = (h * Math.PI) / 180;
    return pack([...oklabToRgb(l, c * Math.cos(radians), c * Math.sin(radians)), a]);
  }
  return null;
}

/**
 * `color-mix(in <space>, A p%, B q%)`, mixed in sRGB. Mixing with `transparent` only scales alpha.
 * As CSS Color 5 §2.1 says, a weight outside 0..100% or two 0% weights make it invalid (null); a
 * sum under 100% scales the alpha, and a sum over 100% is scaled down.
 */
function colorMix(body: string): number | null {
  const [, first = "", second = ""] = splitArgs(body);
  const part = (text: string) => {
    const pieces = splitTopLevel(text.trim(), " ");
    const percent = pieces.find((piece) => /^-?[\d.]+%$/.test(piece));
    const color = parseColor(pieces.filter((piece) => piece !== percent).join(" "));
    return { color, weight: percent === undefined ? undefined : parseFloat(percent) / 100 };
  };
  const a = part(first);
  const b = part(second);
  if (a.color === null || b.color === null) return null;
  const weights = [a.weight, b.weight].filter((weight) => weight !== undefined);
  if (weights.some((weight) => !(weight >= 0 && weight <= 1))) return null;
  if (weights.length === 2 && weights.every((weight) => weight === 0)) return null;
  const wa = a.weight ?? (b.weight === undefined ? 0.5 : 1 - b.weight);
  const wb = b.weight ?? 1 - wa;
  const [ra, ga, ba, aa] = unpack(a.color);
  const [rb, gb, bb, ab] = unpack(b.color);
  const total = wa + wb;
  const pa = wa / total;
  const pb = wb / total;
  const mixedAlpha = (aa * pa + ab * pb) * Math.min(1, total);
  if (mixedAlpha === 0) return 0;
  // Premultiplied interpolation, so a transparent side contributes no colour.
  const mix = (ca: number, cb: number) => (ca * aa * pa + cb * ab * pb) / (aa * pa + ab * pb);
  return pack([mix(ra, rb), mix(ga, gb), mix(ba, bb), mixedAlpha]);
}

/** Parses a CSS colour into `0xRRGGBBAA`, or returns null when Nitro UI cannot show it. */
export function parseColor(input: string): number | null {
  const text = input.trim().toLowerCase();
  if (text.startsWith("#")) return hex(text);
  if (Object.hasOwn(NAMED, text)) return NAMED[text]!;
  const match = /^([a-z-]+)\((.*)\)$/s.exec(text);
  if (match === null) return null;
  const [, name = "", body = ""] = match;
  if (name === "color-mix") return colorMix(body);
  return functional(name, body);
}
