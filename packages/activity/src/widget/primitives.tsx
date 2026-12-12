import type { ReactNode } from "react";
import type { AnyRouter, RegisteredRouter } from "@tanstack/router-core";
import type { RouteTarget } from "flyck/kit";
import type {
  FontWeight,
  GaugeNode,
  LayoutNode,
  LinkNode,
  SpacerNode,
  StackNode,
  TextFont,
  TextNode,
  WidgetColor,
} from "./layout";

/** What a primitive's `toNode` gets from the renderer. */
export interface PrimitiveContext {
  /** Renders children to nodes. */
  children(children: ReactNode): LayoutNode[];
  /** Renders children to their text, for `Text`. */
  text(children: ReactNode): string;
  /** The URL a `Link` target opens. */
  url(target: RouteTarget<AnyRouter, string | undefined>): string;
}

export const PRIMITIVE = Symbol.for("flyck.widget.primitive");

/** A widget primitive: a component the renderer turns into a layout node instead of calling. */
export interface Primitive<TProps> {
  (props: TProps): null;
  [PRIMITIVE]: (props: TProps, context: PrimitiveContext) => LayoutNode | undefined;
  displayName: string;
}

/**
 * Makes a layout primitive: a component the renderer turns into a node with `toNode` instead of
 * calling it. For flyck packages that add primitives to the shared layout, such as notifications'
 * `Image`.
 */
export function primitive<TProps>(
  name: string,
  toNode: (props: TProps, context: PrimitiveContext) => LayoutNode | undefined,
): Primitive<TProps> {
  const component = (() => {
    if (process.env.NODE_ENV !== "production") {
      console.warn(`flyck: <${name}> is a widget primitive; it draws only in a widget's component, not on a screen.`);
    }
    return null;
  }) as unknown as Primitive<TProps>;
  component[PRIMITIVE] = toNode;
  component.displayName = name;
  return component;
}

/** Copies the defined fields only, so the layout holds no `undefined` keys. */
export function defined<T extends object>(node: T): T {
  return Object.fromEntries(Object.entries(node).filter(([, value]) => value !== undefined)) as T;
}

interface StackProps {
  /** Points between children. */
  spacing?: number;
  padding?: number;
  background?: WidgetColor;
  children?: ReactNode;
}

export interface VStackProps extends StackProps {
  /** How children line up across the stack. Defaults to leading. */
  alignment?: "leading" | "center" | "trailing";
}

export interface HStackProps extends StackProps {
  /** How children line up across the stack. Defaults to center. */
  alignment?: "top" | "center" | "bottom";
}

/** Lays its children out top to bottom. */
export const VStack = primitive<VStackProps>("VStack", (props, context) =>
  defined<StackNode>({
    type: "vstack",
    spacing: props.spacing,
    align: props.alignment,
    padding: props.padding,
    background: props.background,
    children: context.children(props.children),
  }),
);

/** Lays its children out side by side. */
export const HStack = primitive<HStackProps>("HStack", (props, context) =>
  defined<StackNode>({
    type: "hstack",
    spacing: props.spacing,
    align: props.alignment,
    padding: props.padding,
    background: props.background,
    children: context.children(props.children),
  }),
);

export interface TextProps {
  /** A text style that scales with the reader's text size. Defaults to body. */
  font?: TextFont;
  weight?: FontWeight;
  /** Defaults to primary, the system's label colour. */
  color?: WidgetColor;
  lineLimit?: number;
  /** Strings and numbers, joined. */
  children?: ReactNode;
}

/** A run of text. */
export const Text = primitive<TextProps>("Text", (props, context) =>
  defined<TextNode>({
    type: "text",
    text: context.text(props.children),
    font: props.font,
    weight: props.weight,
    color: props.color,
    lineLimit: props.lineLimit,
  }),
);

export interface GaugeProps {
  value: number;
  /** Defaults to 0. */
  min?: number;
  /** Defaults to 1. */
  max?: number;
  /** A ring on iOS; Android draws a bar either way, since Glance has no determinate ring. */
  style?: "linear" | "circular";
  /** Shown beside a bar, or inside a ring. */
  label?: string;
  color?: WidgetColor;
}

/** How far a value is between `min` and `max`. */
export const Gauge = primitive<GaugeProps>("Gauge", (props) => {
  const min = props.min ?? 0;
  const max = props.max ?? 1;
  const fraction = max === min ? 0 : (props.value - min) / (max - min);
  return defined<GaugeNode>({
    type: "gauge",
    value: Math.round(Math.min(1, Math.max(0, fraction)) * 1000) / 1000,
    style: props.style,
    label: props.label,
    color: props.color,
  });
});

/** A linear `Gauge`. */
export const ProgressView = primitive<Omit<GaugeProps, "style">>("ProgressView", (props, context) =>
  Gauge[PRIMITIVE]({ ...props, style: "linear" }, context),
);

export interface SpacerProps {
  minLength?: number;
}

/** Takes the free space along its stack. */
export const Spacer = primitive<SpacerProps>("Spacer", (props) =>
  defined<SpacerNode>({ type: "spacer", minLength: props.minLength }),
);

export type LinkProps<
  TRouter extends AnyRouter = RegisteredRouter,
  TTo extends string | undefined = string,
> = RouteTarget<TRouter, TTo> & { children?: ReactNode };

const LinkPrimitive = primitive<LinkProps<AnyRouter, string>>("Link", (props, context) => {
  const { children, ...target } = props;
  return {
    type: "link",
    url: context.url(target as RouteTarget<AnyRouter, string>),
    children: context.children(children),
  } satisfies LinkNode;
});

/**
 * Opens a route of the app when tapped, typed against the route tree like flyck's `Link`. It opens
 * through `widgetUrl`, so the app sees `source: 'widget'`. A small widget is one tap target: there
 * the first `Link` sets the whole widget's URL.
 */
export const Link = LinkPrimitive as unknown as <
  TRouter extends AnyRouter = RegisteredRouter,
  const TTo extends string | undefined = string,
>(
  props: LinkProps<TRouter, TTo>,
) => null;
