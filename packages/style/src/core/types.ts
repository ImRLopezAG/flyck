/** A runtime condition a style layer depends on. Platform conditions never reach this type: they resolve at build time. */
export type Condition =
  | { kind: "scheme"; value: "light" | "dark" }
  | { kind: "width" | "height"; min?: number; max?: number }
  | { kind: "orientation"; value: "portrait" | "landscape" }
  | { kind: "motion"; value: "reduce" | "no-preference" }
  | { kind: "state"; value: "active" | "focus" }
  | { kind: "group"; value: "active" | "focus"; name?: string };

/** A CSS declaration: property and value text. */
export type Declaration = readonly [property: string, value: string];

/** Declarations that apply while every condition holds, ordered by cascade position. */
export interface Layer {
  when: Condition[];
  decls: Declaration[];
  /** Cascade order: specificity first, then source order. */
  order: number;
}

/** Everything the resolver knows about a stylesheet, serialisable into the bundle. */
export interface StyleTable {
  /** Layers per class name. */
  classes: Record<string, Layer[]>;
  /** Custom properties defined on `:root`, conditional ones included. */
  root: Layer[];
  /** `@property` initial values. */
  initial: Record<string, string>;
  /** Registered custom properties that do not inherit. */
  noInherit: string[];
  /**
   * Root variables besides `--color-theme-*` that apps set at runtime with `setRootVariables`, from the style
   * plugins' `runtimeVariables` option. Classes reading one stay dynamic.
   */
  runtime?: string[];
}

export type LayoutLength = number | `${number}%`;

/** Nitro UI `layout` props. */
export type LayoutProps = Record<string, number | string>;

export interface BoxShadow {
  offsetX: number;
  offsetY: number;
  blurRadius?: number;
  spreadDistance?: number;
  color: number;
  inset?: boolean;
}

export interface LinearGradient {
  type: "linear-gradient";
  colors: number[];
  locations?: number[];
  start?: { x: number; y: number };
  end?: { x: number; y: number };
}

/** A colour per colour scheme, 0xRRGGBBAA each, which native views switch between without JavaScript. */
export interface DynamicColor {
  light: number;
  dark: number;
}

/** Values a view shows while pressed, which native applies on touch down and restores on touch up. */
export interface PressedStyle {
  opacity?: number;
  scale?: number;
  backgroundColor?: number;
  borderColor?: number;
  /** Seconds, from the element's transition. */
  duration?: number;
}

/** Nitro UI `style` props. */
export interface StyleProps {
  background?: number | LinearGradient | DynamicColor;
  cornerRadius?: number;
  borderColor?: number | DynamicColor;
  boxShadow?: BoxShadow[];
  opacity?: number;
  translateX?: number;
  translateY?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  rotate?: number;
}

/** Nitro UI `Text` props. */
export interface TextProps {
  color?: number | DynamicColor;
  fontSize?: number;
  fontWeight?: "regular" | "medium" | "semibold" | "bold";
  lineHeight?: number;
  textAlign?: "start" | "center" | "end" | "justify";
  numberOfLines?: number;
  ellipsizeMode?: "tail" | "clip";
}

/** A native animation for property changes. */
export interface Transition {
  /** Style keys that animate. */
  keys: string[];
  /** Seconds. */
  duration: number;
  curve: "linear" | "easeIn" | "easeOut" | "easeInOut";
}

/** The props one element's styles resolve to. */
export interface NativeStyle {
  layout?: LayoutProps;
  style?: StyleProps;
  text?: TextProps;
  transition?: Transition;
}

/** Something a style uses that Nitro UI cannot render. */
export interface StyleWarning {
  className?: string;
  /** The front end whose CSS produced it, when the stylesheet was told. */
  tag?: string;
  declaration: string;
  message: string;
}

/** Values a resolution reads from the running app. */
export interface ResolveEnv {
  safeArea?: { top: number; right: number; bottom: number; left: number };
}
