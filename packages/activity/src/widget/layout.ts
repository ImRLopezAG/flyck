/**
 * The widget layout: what `setData` renders a widget's component to, and what the native renderer
 * in the widget extension draws. It is versioned JSON; see docs/research/react-widgets-design.md
 * for the evolution rules. In short: within one version, new node types and new optional fields
 * may be added, and renderers skip what they don't know. Anything else is a new version.
 */

/** The layout version this build writes. */
export const LAYOUT_VERSION = 1;

/** The widget sizes a widget can offer: the system families on iOS, cell sizes on Android. */
export type WidgetFamily = "small" | "medium" | "large";
export const WIDGET_FAMILIES: readonly WidgetFamily[] = ["small", "medium", "large"];

/** Text colours that follow the system's light and dark appearance. */
export type LabelColor = "primary" | "secondary" | "tertiary";
/** System tints, the same names on both platforms. */
export type SystemColor =
  | "accent"
  | "red"
  | "orange"
  | "yellow"
  | "green"
  | "mint"
  | "teal"
  | "cyan"
  | "blue"
  | "indigo"
  | "purple"
  | "pink"
  | "brown"
  | "gray";
/** A colour from the app's `defineTheme`, read from the light or dark scheme by the native renderer. */
export type ThemeColor =
  `theme.${"primary" | "background" | "card" | "text" | "border" | "notification" | "secondaryText"}`;
/**
 * A colour in a widget. Names travel as names and resolve natively, so the widget follows dark mode
 * while the app is closed; a hex literal is the same in both schemes.
 */
export type WidgetColor = LabelColor | SystemColor | ThemeColor | `#${string}`;

export type TextFont =
  | "largeTitle"
  | "title"
  | "title2"
  | "title3"
  | "headline"
  | "body"
  | "callout"
  | "subheadline"
  | "footnote"
  | "caption"
  | "caption2";
export type FontWeight = "regular" | "medium" | "semibold" | "bold" | "heavy";

export interface StackNode {
  type: "vstack" | "hstack";
  spacing?: number;
  /** Cross-axis alignment: leading, center or trailing for a VStack; top, center or bottom for an HStack. */
  align?: "leading" | "center" | "trailing" | "top" | "bottom";
  padding?: number;
  background?: WidgetColor;
  children: LayoutNode[];
}

export interface TextNode {
  type: "text";
  text: string;
  font?: TextFont;
  weight?: FontWeight;
  color?: WidgetColor;
  lineLimit?: number;
}

export interface GaugeNode {
  type: "gauge";
  /** 0 to 1. */
  value: number;
  style?: "linear" | "circular";
  label?: string;
  color?: WidgetColor;
}

export interface SpacerNode {
  type: "spacer";
  minLength?: number;
}

export interface LinkNode {
  type: "link";
  /** A `widgetUrl`, opened through the app's linking with `source: 'widget'`. */
  url: string;
  children: LayoutNode[];
}

/**
 * An image. Added within version 1: the widget renderers skip it as an unknown node, and the
 * notification renderers draw it. Sizes are points on iOS and dp on Android.
 */
export interface ImageNode {
  type: "image";
  /** An `http(s)://` or `file://` URL. */
  src: string;
  width?: number;
  height?: number;
  /** Clipped to a circle. */
  round?: boolean;
  /** `fill` crops to the frame (the default); `fit` letterboxes inside it. */
  fit?: "fill" | "fit";
}

export type LayoutNode = StackNode | TextNode | GaugeNode | SpacerNode | LinkNode | ImageNode;

/** A theme colour in both schemes, as `defineTheme` resolved it: a hex string, an RRGGBBAA number or a system name. */
export interface PaletteColor {
  light: string | number;
  dark: string | number;
}

/** What is stored under `flyck.widget.<id>` in the storage the app shares with its widgets. */
export interface WidgetPayload<TData = unknown> {
  v: typeof LAYOUT_VERSION;
  /** The validated data, so `useWidget` reads it back after the app restarts. */
  data: TData;
  /** The layout for each family the widget offers. */
  families: Partial<Record<WidgetFamily, LayoutNode>>;
  /** The theme colours the layout names, in both schemes. */
  palette?: Record<string, PaletteColor>;
}

/** The colour keys of `defineTheme` a layout can name as `theme.<key>`. */
export const THEME_COLOR_KEYS = [
  "primary",
  "background",
  "card",
  "text",
  "border",
  "notification",
  "secondaryText",
] as const;

/** A theme's colours, as `getTheme(scheme)` returns them. */
export interface ThemeColors {
  colors: Readonly<Record<(typeof THEME_COLOR_KEYS)[number], string | number>>;
}

/**
 * The theme colours a rendered layout names, in both schemes, or undefined when it names none or
 * the app has no theme. `layout` is the layout as JSON.
 */
export function layoutPalette(
  layout: string,
  light: ThemeColors | undefined,
  dark: ThemeColors | undefined,
): Record<string, PaletteColor> | undefined {
  if (light === undefined || dark === undefined) return undefined;
  const used = THEME_COLOR_KEYS.filter((key) => layout.includes(`"theme.${key}"`));
  if (used.length === 0) return undefined;
  return Object.fromEntries(used.map((key) => [`theme.${key}`, { light: light.colors[key], dark: dark.colors[key] }]));
}

/** The storage key of a widget's payload. */
export const widgetStorageKey = (id: string) => `flyck.widget.${id}`;

/** The native widget kind of an id: `next-order` is `NextOrderWidget`, as `flyck add widget` names kinds. */
export function widgetKind(id: string): string {
  return `${id
    .split("-")
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join("")}Widget`;
}
