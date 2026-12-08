import { parseColor } from "./color";
import type {
  BoxShadow,
  LayoutLength,
  LinearGradient,
  NativeStyle,
  ResolveEnv,
  StyleWarning,
  Transition,
} from "./types";
import { parseAngle, parseLength, parseNumber, parseTime, round, splitArgs, splitTopLevel } from "./values";

/** Properties with no visible effect in a native view, dropped without a warning. */
const SILENT = new Set([
  "box-sizing",
  "-webkit-font-smoothing",
  "-moz-osx-font-smoothing",
  "text-rendering",
  "-webkit-tap-highlight-color",
  "-webkit-text-size-adjust",
  "text-size-adjust",
  "transition-behavior",
  "will-change",
  "border-style",
  "outline-style",
  "-webkit-box-orient",
  "font-feature-settings",
  "font-variation-settings",
  "tab-size",
  "-webkit-appearance",
  "appearance",
  "cursor",
  "user-select",
  "-webkit-user-select",
  "pointer-events",
  "touch-action",
]);

const DISPLAY_FLEX = new Set(["flex", "block", "inline-flex", "inline-block", "flow-root", "-webkit-box"]);

const TEXT_ALIGN: Record<string, "start" | "center" | "end" | "justify"> = {
  left: "start",
  start: "start",
  center: "center",
  right: "end",
  end: "end",
  justify: "justify",
};

const ALIGN = new Set(["flex-start", "flex-end", "center", "stretch", "baseline"]);
const JUSTIFY = new Set(["flex-start", "flex-end", "center", "space-between", "space-around", "space-evenly"]);
const alias = (value: string) => (value === "start" ? "flex-start" : value === "end" ? "flex-end" : value);

/** CSS properties a transition names, as the Nitro UI style keys they animate. */
const TRANSITION_KEYS: Record<string, string[]> = {
  opacity: ["opacity"],
  transform: ["translateX", "translateY", "scale", "scaleX", "scaleY", "rotate"],
  translate: ["translateX", "translateY"],
  scale: ["scale", "scaleX", "scaleY"],
  rotate: ["rotate"],
  "background-color": ["background"],
  background: ["background"],
  "border-color": ["borderColor"],
  "border-radius": ["cornerRadius"],
};
TRANSITION_KEYS.colors = [...TRANSITION_KEYS["background-color"]!, ...TRANSITION_KEYS["border-color"]!];
TRANSITION_KEYS.all = [...new Set(Object.values(TRANSITION_KEYS).flat())];

function curve(text: string): Transition["curve"] | null {
  const value = text.trim();
  if (value === "linear") return "linear";
  if (value === "ease-in") return "easeIn";
  if (value === "ease-out") return "easeOut";
  if (value === "ease" || value === "ease-in-out") return "easeInOut";
  const bezier = /^cubic-bezier\((.*)\)$/.exec(value);
  if (bezier === null) return null;
  const [x1 = 0, , x2 = 1] = splitArgs(bezier[1]!).map(Number);
  if (x1 > 0 && x2 < 1) return "easeInOut";
  if (x1 > 0) return "easeIn";
  if (x2 < 1) return "easeOut";
  return "linear";
}

function fontWeight(text: string): "regular" | "medium" | "semibold" | "bold" | null {
  const weight = text === "normal" ? 400 : text === "bold" ? 700 : Number(text);
  if (!Number.isFinite(weight)) return null;
  if (weight < 450) return "regular";
  if (weight < 550) return "medium";
  if (weight < 650) return "semibold";
  return "bold";
}

/** `to right`, `45deg` or a default, as start and end points in normalised view coordinates. */
function gradientDirection(text: string | undefined): Pick<LinearGradient, "start" | "end"> | null {
  const words = (text ?? "to bottom").replace(/\s+in\s+[\w-]+(\s+\w+ hue)?$/, "").trim();
  const sides: Record<string, [number, number]> = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
  let dx: number;
  let dy: number;
  if (words.startsWith("to ")) {
    dx = 0;
    dy = 0;
    for (const word of words.slice(3).split(/\s+/)) {
      const side = sides[word];
      if (side === undefined) return null;
      dx += side[0];
      dy += side[1];
    }
  } else {
    const angle = parseAngle(words);
    if (angle === null) return null;
    const radians = (angle * Math.PI) / 180;
    dx = Math.sin(radians);
    dy = -Math.cos(radians);
  }
  const point = (sign: number) => ({ x: round(0.5 + (sign * dx) / 2), y: round(0.5 + (sign * dy) / 2) });
  return { start: point(-1), end: point(1) };
}

function linearGradient(text: string): LinearGradient | null {
  const match = /^linear-gradient\((.*)\)$/s.exec(text.trim());
  if (match === null) return null;
  const args = splitArgs(match[1]!).filter((arg) => arg !== "");
  const first = args[0] ?? "";
  const hasDirection = /^(to |in |-?[\d.]+(deg|turn|rad|grad))/.test(first);
  const direction = gradientDirection(hasDirection ? first : undefined);
  if (direction === null) return null;
  const colors: number[] = [];
  const locations: (number | undefined)[] = [];
  for (const stop of hasDirection ? args.slice(1) : args) {
    const parts = splitTopLevel(stop, " ");
    const position = parts.length > 1 ? parseNumber(parts[parts.length - 1]!) : null;
    const color = parseColor(position === null ? stop : parts.slice(0, -1).join(" "));
    if (color === null) return null;
    colors.push(color);
    locations.push(position ?? undefined);
  }
  if (colors.length < 2) return null;
  const gradient: LinearGradient = { type: "linear-gradient", colors, ...direction };
  if (locations.every((location) => location !== undefined)) gradient.locations = locations as number[];
  return gradient;
}

function boxShadows(text: string, env: ResolveEnv): BoxShadow[] | null {
  if (text.trim() === "none") return [];
  const shadows: BoxShadow[] = [];
  for (const layer of splitArgs(text)) {
    const parts = splitTopLevel(layer, " ");
    const inset = parts.includes("inset");
    const lengths: number[] = [];
    let color: number | null = 0x000000ff;
    for (const part of parts) {
      if (part === "inset") continue;
      const length = parseLength(part, env);
      if (typeof length === "number") lengths.push(length);
      else if ((color = parseColor(part)) === null) return null;
    }
    if (lengths.length < 2) return null;
    // Tailwind fills unused shadow slots with `0 0 #0000`; a fully transparent shadow draws nothing.
    if ((color & 255) === 0) continue;
    const shadow: BoxShadow = { offsetX: lengths[0]!, offsetY: lengths[1]!, color };
    if (lengths[2] !== undefined) shadow.blurRadius = lengths[2];
    if (lengths[3] !== undefined) shadow.spreadDistance = lengths[3];
    if (inset) shadow.inset = true;
    shadows.push(shadow);
  }
  return shadows;
}

/** Expands 1–4 box values into top, right, bottom, left. */
function box(values: string[]): [string, string, string, string] | null {
  const [a, b = a, c = a, d = b] = values;
  if (a === undefined || values.length > 4) return null;
  return [a, b!, c!, d!];
}

type Out = NativeStyle & {
  layout: NonNullable<NativeStyle["layout"]>;
  style: NonNullable<NativeStyle["style"]>;
  text: NonNullable<NativeStyle["text"]>;
};

interface TransitionParts {
  properties?: string[];
  duration?: number;
  curve?: Transition["curve"];
}

/**
 * Maps resolved CSS declarations, in cascade order, onto Nitro UI's `layout`, `style` and `Text` props.
 * A declaration whose value Nitro UI cannot use leaves earlier ones in place, as a browser keeps the last
 * declaration it understands.
 */
export function mapDeclarations(
  decls: readonly (readonly [string, string | null])[],
  env: ResolveEnv = {},
): { native: NativeStyle; warnings: StyleWarning[] } {
  const out: Out = { layout: {}, style: {}, text: {} };
  const warnings = new Map<string, StyleWarning>();
  const mapped = new Set<string>();
  const failed = new Map<string, string>();
  const transition: TransitionParts = {};
  let lineHeight: { value: number; relative: boolean } | undefined;
  let lineClamp = false;

  const unsupported = (property: string, value: string, message?: string) => {
    const declaration = `${property}: ${value}`;
    warnings.set(declaration, { declaration, message: message ?? `\`${declaration}\` is not supported by Nitro UI` });
  };
  const length = (value: string) => parseLength(value, env);
  const setLayout = (key: string, value: string | number | null) => {
    if (value === null) return false;
    out.layout[key] = value;
    return true;
  };
  const edges = (prefix: "padding" | "margin" | "inset", value: string) => {
    const sides = box(splitTopLevel(value, " "));
    if (sides === null) return false;
    const parsed = sides.map((side) => (prefix === "margin" && side === "auto" ? "auto" : length(side)));
    if (parsed.some((side) => side === null)) return false;
    const [top, right, bottom, left] = parsed as LayoutLength[];
    if (prefix === "inset") {
      Object.assign(out.layout, { top, right, bottom, left });
      return true;
    }
    if (top === right && right === bottom && bottom === left) {
      delete out.layout[`${prefix}Horizontal`];
      delete out.layout[`${prefix}Vertical`];
      for (const side of ["Top", "Right", "Bottom", "Left"]) delete out.layout[`${prefix}${side}`];
      out.layout[prefix] = top!;
    } else
      Object.assign(out.layout, {
        [`${prefix}Top`]: top,
        [`${prefix}Right`]: right,
        [`${prefix}Bottom`]: bottom,
        [`${prefix}Left`]: left,
      });
    return true;
  };
  const axis = (prefix: "padding" | "margin", which: "Horizontal" | "Vertical", value: string) => {
    const parts = splitTopLevel(value, " ");
    const [start, end = start] = parts.map((part) => (prefix === "margin" && part === "auto" ? "auto" : length(part)));
    if (start === null || end === null || start === undefined) return false;
    if (start === end) return setLayout(`${prefix}${which}`, start);
    const [a, b] = which === "Horizontal" ? ["Left", "Right"] : ["Top", "Bottom"];
    out.layout[`${prefix}${a}`] = start;
    out.layout[`${prefix}${b}`] = end!;
    return true;
  };
  const transform = (value: string) => {
    if (value.trim() === "none") {
      for (const key of TRANSITION_KEYS.transform!) delete out.style[key as "scale"];
      return true;
    }
    for (const part of splitTopLevel(value, " ")) {
      const match = /^([a-zA-Z0-9]+)\((.*)\)$/.exec(part);
      if (match === null) return false;
      const args = splitArgs(match[2]!);
      const fn = match[1]!.toLowerCase();
      if (fn === "translate" || fn === "translatex" || fn === "translatey" || fn === "translate3d") {
        const [x, y] =
          fn === "translatey" ? [undefined, args[0]] : [args[0], fn === "translatex" ? undefined : args[1]];
        const tx = x === undefined ? 0 : length(x);
        const ty = y === undefined ? 0 : length(y);
        if (typeof tx !== "number" || typeof ty !== "number") return false;
        if (fn !== "translatey") out.style.translateX = tx;
        if (fn !== "translatex") out.style.translateY = ty;
      } else if (fn === "scale" || fn === "scalex" || fn === "scaley" || fn === "scale3d") {
        const values = args.map((arg) => parseNumber(arg, env));
        if (values.some((v) => v === null) || values.length === 0) return false;
        if (fn === "scalex") out.style.scaleX = values[0]!;
        else if (fn === "scaley") out.style.scaleY = values[0]!;
        else scale(values[0]!, values[1] ?? values[0]!);
      } else if (fn === "rotate" || fn === "rotatez") {
        const angle = parseAngle(args[0] ?? "");
        if (angle === null) return false;
        out.style.rotate = angle;
      } else return false;
    }
    return true;
  };
  const scale = (x: number, y: number) => {
    delete out.style.scale;
    delete out.style.scaleX;
    delete out.style.scaleY;
    if (x === y) out.style.scale = round(x);
    else Object.assign(out.style, { scaleX: round(x), scaleY: round(y) });
  };

  const apply = (property: string, value: string): boolean | "silent" => {
    const v = value.trim();
    switch (property) {
      case "width":
      case "height":
      case "min-width":
      case "min-height":
      case "max-width":
      case "max-height":
      case "top":
      case "right":
      case "bottom":
      case "left":
      case "gap":
      case "row-gap":
      case "column-gap":
      case "border-width": {
        if ((property.startsWith("max-") && v === "none") || v === "auto") {
          delete out.layout[camel(property)];
          return true;
        }
        if (property === "border-width" && splitTopLevel(v, " ").length > 1) {
          const sides = box(splitTopLevel(v, " "))!.map(length);
          if (new Set(sides).size !== 1) return false;
          return setLayout("borderWidth", sides[0]!);
        }
        return setLayout(camel(property), length(v));
      }
      case "padding":
      case "margin":
      case "inset":
        return edges(property, v);
      case "padding-inline":
      case "margin-inline":
        return axis(property.split("-")[0] as "padding", "Horizontal", v);
      case "padding-block":
      case "margin-block":
        return axis(property.split("-")[0] as "padding", "Vertical", v);
      case "padding-top":
      case "padding-right":
      case "padding-bottom":
      case "padding-left":
      case "margin-top":
      case "margin-right":
      case "margin-bottom":
      case "margin-left":
        return setLayout(camel(property), property.startsWith("margin") && v === "auto" ? "auto" : length(v));
      case "padding-inline-start":
      case "padding-inline-end":
      case "margin-inline-start":
      case "margin-inline-end":
        return setLayout(
          camel(property.replace("inline-start", "left").replace("inline-end", "right")),
          property.startsWith("margin") && v === "auto" ? "auto" : length(v),
        );
      case "inset-inline":
        return axis("inset" as "padding", "Horizontal", v) && moveInset("Horizontal");
      case "inset-block":
        return axis("inset" as "padding", "Vertical", v) && moveInset("Vertical");
      case "aspect-ratio": {
        const [w = "", h = "1"] = v.split("/").map((part) => part.trim());
        const ratio = (parseNumber(w) ?? Number.NaN) / (parseNumber(h) ?? Number.NaN);
        return Number.isFinite(ratio) ? setLayout("aspectRatio", round(ratio)) : v === "auto" ? "silent" : false;
      }
      case "flex": {
        if (v === "none") return setLayout("flexGrow", 0) && setLayout("flexShrink", 0);
        if (v === "auto") return setLayout("flexGrow", 1) && setLayout("flexShrink", 1);
        const [grow, shrink] = splitTopLevel(v, " ").map((part) => parseNumber(part));
        if (grow === null || grow === undefined) return false;
        if (shrink === undefined || shrink === 1) return setLayout("flex", grow);
        return setLayout("flexGrow", grow) && setLayout("flexShrink", shrink ?? 1);
      }
      case "flex-grow":
      case "flex-shrink":
        return setLayout(camel(property), parseNumber(v));
      case "flex-basis":
        return v === "auto" || v === "0%" || v === "0" || v === "0px" ? "silent" : false;
      case "flex-direction":
        return ["row", "row-reverse", "column", "column-reverse"].includes(v) && setLayout("flexDirection", v);
      case "flex-wrap":
        return ["wrap", "nowrap", "wrap-reverse"].includes(v) && setLayout("flexWrap", v);
      case "justify-content":
        return JUSTIFY.has(alias(v)) && setLayout("justifyContent", alias(v));
      case "align-items":
      case "align-self": {
        const value = alias(v);
        const ok = ALIGN.has(value) || (property === "align-self" && value === "auto");
        return ok && setLayout(camel(property), value);
      }
      case "position":
        return ["absolute", "relative", "static"].includes(v) && setLayout("position", v);
      case "overflow": {
        const [x, y = x] = splitTopLevel(v, " ");
        const value = x === "auto" ? "scroll" : x === "clip" ? "hidden" : x;
        return x === y && ["visible", "hidden", "scroll"].includes(value!) && setLayout("overflow", value!);
      }
      case "overflow-x":
      case "overflow-y":
        return false;
      case "display":
        if (DISPLAY_FLEX.has(v)) return "silent";
        unsupported(
          property,
          v,
          `\`display: ${v}\` is not supported by Nitro UI${v.includes("grid") ? "; use flex rows and columns" : ""}`,
        );
        return "silent";
      case "background-color": {
        const color = parseColor(v);
        if (color === null) return false;
        out.style.background = color;
        return true;
      }
      case "background":
      case "background-image": {
        if (v === "none") return property === "background-image" ? (delete out.style.background, true) : false;
        const gradient = linearGradient(v);
        if (gradient !== null) {
          out.style.background = gradient;
          return true;
        }
        const color = property === "background" ? parseColor(v) : null;
        if (color === null) return false;
        out.style.background = color;
        return true;
      }
      case "border-radius": {
        const corners = splitTopLevel(v.split("/")[0]!.trim(), " ").map(length);
        if (corners.some((corner) => typeof corner !== "number") || new Set(corners).size !== 1) return false;
        // A pill radius such as 3.4e38px clamps to the view; native layers want a finite number.
        out.style.cornerRadius = Math.min(corners[0] as number, 1e6);
        return true;
      }
      case "border-color": {
        const colors = splitTopLevel(v, " ").map(parseColor);
        if (colors.some((color) => color === null) || new Set(colors).size !== 1) return false;
        out.style.borderColor = colors[0]!;
        return true;
      }
      case "border": {
        for (const part of splitTopLevel(v, " ")) {
          const width = length(part);
          const color = parseColor(part);
          if (typeof width === "number") out.layout.borderWidth = width;
          else if (color !== null) out.style.borderColor = color;
          else if (!["solid", "none"].includes(part)) return false;
        }
        return true;
      }
      case "box-shadow": {
        const shadows = boxShadows(v, env);
        if (shadows === null) return false;
        if (shadows.length === 0) delete out.style.boxShadow;
        else out.style.boxShadow = shadows;
        return true;
      }
      case "opacity": {
        const opacity = parseNumber(v);
        if (opacity === null) return false;
        out.style.opacity = round(opacity);
        return true;
      }
      case "transform":
        return transform(v);
      case "translate": {
        if (v === "none") return transform("none");
        const [x = "0", y = "0"] = splitTopLevel(v, " ");
        return transform(`translate(${x}, ${y})`);
      }
      case "scale": {
        if (v === "none") return true;
        const [x = "1", y = x] = splitTopLevel(v, " ");
        const sx = parseNumber(x, env);
        const sy = parseNumber(y, env);
        if (sx === null || sy === null) return false;
        scale(sx, sy);
        return true;
      }
      case "rotate": {
        const angle = v === "none" ? 0 : parseAngle(v);
        if (angle === null) return false;
        out.style.rotate = angle;
        return true;
      }
      case "color": {
        const color = parseColor(v);
        if (color === null) return false;
        out.text.color = color;
        return true;
      }
      case "font-size": {
        const size = length(v);
        if (typeof size !== "number") return false;
        out.text.fontSize = size;
        return true;
      }
      case "font-weight": {
        const weight = fontWeight(v);
        if (weight === null) return false;
        out.text.fontWeight = weight;
        return true;
      }
      case "line-height": {
        if (v === "normal") {
          lineHeight = undefined;
          return true;
        }
        const ratio = parseNumber(v);
        if (ratio !== null && !v.trim().endsWith("%")) {
          lineHeight = { value: ratio, relative: true };
          return true;
        }
        const points = length(v);
        if (typeof points === "number") lineHeight = { value: points, relative: false };
        else if (typeof points === "string") lineHeight = { value: parseFloat(points) / 100, relative: true };
        else return false;
        return true;
      }
      case "text-align": {
        const align = TEXT_ALIGN[v];
        if (align === undefined) return false;
        out.text.textAlign = align;
        return true;
      }
      case "-webkit-line-clamp":
      case "line-clamp": {
        if (v === "none" || v === "unset") {
          delete out.text.numberOfLines;
          return true;
        }
        const lines = parseNumber(v);
        if (lines === null) return false;
        out.text.numberOfLines = lines;
        lineClamp = true;
        out.text.ellipsizeMode ??= "tail";
        return true;
      }
      case "white-space":
      case "text-wrap":
        if (v === "nowrap") out.text.numberOfLines = 1;
        else if (!lineClamp) delete out.text.numberOfLines;
        return true;
      case "text-overflow":
        if (v === "ellipsis") out.text.ellipsizeMode = "tail";
        else if (v === "clip") out.text.ellipsizeMode = "clip";
        else return false;
        return true;
      case "transition-property":
        transition.properties = v === "none" ? [] : splitArgs(v);
        return true;
      case "transition-duration": {
        const duration = parseTime(splitArgs(v)[0] ?? "");
        if (duration === null) return false;
        transition.duration = duration;
        return true;
      }
      case "transition-timing-function": {
        const easing = curve(splitArgs(v)[0] ?? "");
        if (easing === null) return false;
        transition.curve = easing;
        return true;
      }
      case "transition": {
        if (v === "none") {
          transition.properties = [];
          return true;
        }
        const properties: string[] = [];
        // The first time in the shorthand is the duration, the second the delay; a later
        // declaration's duration replaces an earlier one's.
        let duration: number | undefined;
        for (const item of splitArgs(v)) {
          for (const part of splitTopLevel(item, " ")) {
            const time = parseTime(part);
            const easing = curve(part);
            if (time !== null) duration ??= time;
            else if (easing !== null) transition.curve = easing;
            else properties.push(part);
          }
        }
        if (duration !== undefined) transition.duration = duration;
        transition.properties = properties.length === 0 ? ["all"] : properties;
        return true;
      }
      case "transition-delay":
        return parseTime(v) === 0 ? "silent" : false;
      default:
        return false;
    }
  };
  const moveInset = (which: "Horizontal" | "Vertical") => {
    const [a, b] = which === "Horizontal" ? ["left", "right"] : ["top", "bottom"];
    const map = out.layout;
    const single = map[`inset${which}`];
    if (single !== undefined) {
      map[a!] = single;
      map[b!] = single;
      delete map[`inset${which}`];
    } else {
      const cap = (word: string) => word[0]!.toUpperCase() + word.slice(1);
      map[a!] = map[`inset${cap(a!)}`]!;
      map[b!] = map[`inset${cap(b!)}`]!;
      delete map[`inset${cap(a!)}`];
      delete map[`inset${cap(b!)}`];
    }
    return true;
  };

  for (const [property, value] of decls) {
    if (property.startsWith("--") || SILENT.has(property) || value === null) continue;
    // Vendor-prefixed copies of standard properties add nothing natively.
    if (property.startsWith("-") && property !== "-webkit-line-clamp") continue;
    const result = apply(property, value);
    if (result === true || result === "silent") {
      mapped.add(property);
      failed.delete(property);
    } else if (!mapped.has(property)) failed.set(property, value);
  }
  for (const [property, value] of failed) unsupported(property, value);

  if (lineHeight !== undefined) {
    const fontSize = out.text.fontSize ?? 17;
    out.text.lineHeight = round(lineHeight.relative ? lineHeight.value * fontSize : lineHeight.value);
  }
  const native: NativeStyle = {};
  if (Object.keys(out.layout).length > 0) native.layout = out.layout;
  if (Object.keys(out.style).length > 0) native.style = out.style;
  if (Object.keys(out.text).length > 0) native.text = out.text;
  if (transition.properties !== undefined && transition.properties.length > 0) {
    const keys = [...new Set(transition.properties.flatMap((property) => TRANSITION_KEYS[property] ?? []))];
    const duration = transition.duration ?? 0;
    if (keys.length > 0 && duration > 0) native.transition = { keys, duration, curve: transition.curve ?? "easeInOut" };
  }
  return { native, warnings: [...warnings.values()] };
}

function camel(property: string) {
  return property.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
}
