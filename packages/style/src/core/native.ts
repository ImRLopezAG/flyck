import type { DynamicColor, NativeStyle, PressedStyle, StyleProps, TextProps } from "./types";

// What native can take over from JavaScript once a style is resolved for each value of a condition:
// colour pairs that follow the colour scheme, and a pressed style applied on touch.

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

function without<T extends object>(value: T | undefined, keys: readonly string[]): Partial<T> {
  const rest: Record<string, unknown> = { ...value };
  for (const key of keys) delete rest[key];
  return rest as Partial<T>;
}

/** The value where both schemes agree, a colour pair where two colours differ, or false otherwise. */
function pair(light: unknown, dark: unknown): number | DynamicColor | undefined | false {
  if (light === dark) return light as number | undefined;
  if (typeof light !== "number" || typeof dark !== "number") return false;
  return { light, dark };
}

const STYLE_COLORS = ["background", "borderColor"] as const;

/**
 * Merges a style resolved for the light and the dark scheme into one whose differences are colour pairs,
 * or returns undefined when they differ in anything a pair cannot express (layout, text size, a gradient,
 * a transition…). With it, a scheme change costs no JavaScript.
 */
export function schemePair(light: NativeStyle, dark: NativeStyle): NativeStyle | undefined {
  if (!same(light.layout, dark.layout) || !same(light.transition, dark.transition)) return undefined;
  if (!same(without(light.style, STYLE_COLORS), without(dark.style, STYLE_COLORS))) return undefined;
  if (!same(without(light.text, ["color"]), without(dark.text, ["color"]))) return undefined;
  const merged: NativeStyle = { ...light };
  if (light.style !== undefined || dark.style !== undefined) {
    const style: StyleProps = { ...light.style };
    for (const key of STYLE_COLORS) {
      const value = pair(light.style?.[key], dark.style?.[key]);
      if (value === false) return undefined;
      if (value === undefined) delete style[key];
      else style[key] = value;
    }
    merged.style = style;
  }
  if (light.text !== undefined || dark.text !== undefined) {
    const color = pair(light.text?.color, dark.text?.color);
    if (color === false) return undefined;
    const text: TextProps = { ...light.text };
    if (color === undefined) delete text.color;
    else text.color = color;
    merged.text = text;
  }
  return merged;
}

const PRESSABLE = ["opacity", "scale", "background", "borderColor"] as const;

/**
 * The pressed style native can apply for the difference between a view at rest and pressed, or undefined
 * when the press changes anything else (layout, text, another transform, a gradient) or nothing at all.
 */
export function pressedSlot(rest: NativeStyle, pressed: NativeStyle): PressedStyle | undefined {
  if (!same(rest.layout, pressed.layout) || !same(rest.text, pressed.text)) return undefined;
  if (!same(rest.transition, pressed.transition)) return undefined;
  if (!same(without(rest.style, PRESSABLE), without(pressed.style, PRESSABLE))) return undefined;
  const slot: PressedStyle = {};
  for (const key of PRESSABLE) {
    const from = rest.style?.[key];
    const to = pressed.style?.[key];
    if (same(from, to)) continue;
    // Native scales the resting transform and restores what the view showed before the press, so a value
    // the press removes, or a colour pair, stays with JavaScript.
    if (typeof to !== "number") return undefined;
    if (key === "scale" && from !== undefined && from !== 1) return undefined;
    if ((key === "background" || key === "borderColor") && from !== undefined && typeof from !== "number") {
      return undefined;
    }
    if (key === "background") slot.backgroundColor = to;
    else slot[key] = to;
  }
  if (Object.keys(slot).length === 0) return undefined;
  const transition = rest.transition;
  if (transition !== undefined && PRESSABLE.some((key) => transition.keys.includes(key))) {
    slot.duration = transition.duration;
  }
  return slot;
}
