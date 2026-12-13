import { Fragment, isValidElement, type ReactElement, type ReactNode } from "react";
import type { AnyRouter } from "@tanstack/router-core";
import type { RouteTarget } from "flyck/kit";
import type { LayoutNode } from "./layout";
import { PRIMITIVE, type Primitive, type PrimitiveContext } from "./primitives";

export interface RenderOptions {
  /** The URL a `Link` target opens; `widgetUrl` in the app. */
  url(target: RouteTarget<AnyRouter, string | undefined>): string;
}

const isPrimitive = (type: unknown): type is Primitive<unknown> => typeof type === "function" && PRIMITIVE in type;

/**
 * Renders a widget's element tree to a layout node. There is no React renderer here: a widget's
 * component is a pure function of its data, so function components are called directly and
 * primitives become nodes. Hooks, state and effects have no place in it, since nothing re-renders.
 * Several top-level nodes are wrapped in a VStack.
 */
export function renderLayout(element: ReactNode, options: RenderOptions): LayoutNode {
  const nodes = renderNodes(element, options);
  return nodes.length === 1 ? nodes[0]! : { type: "vstack", children: nodes };
}

function renderNodes(node: ReactNode, options: RenderOptions): LayoutNode[] {
  const context: PrimitiveContext = {
    children: (children) => renderNodes(children, options),
    text: (children) => textOf(children),
    url: options.url,
  };
  const visit = (current: ReactNode): LayoutNode[] => {
    if (current === null || current === undefined || typeof current === "boolean") return [];
    if (typeof current === "string" || typeof current === "number") return [{ type: "text", text: String(current) }];
    if (Array.isArray(current)) return current.flatMap(visit);
    if (!isValidElement(current)) {
      throw new Error("flyck: a widget's component returned something that is not an element, text or a list of them.");
    }
    const element = current as ReactElement<{ children?: ReactNode }>;
    if (element.type === Fragment) return visit(element.props.children);
    if (isPrimitive(element.type)) {
      const made = element.type[PRIMITIVE](element.props, context);
      return made === undefined ? [] : [made];
    }
    if (typeof element.type === "function") {
      let rendered: ReactNode;
      try {
        rendered = (element.type as (props: unknown) => ReactNode)(element.props);
      } catch (error) {
        const name = (element.type as { displayName?: string; name?: string }).displayName ?? element.type.name;
        throw new Error(
          `flyck: <${name || "Anonymous"}> failed while rendering a widget. A widget's components are plain functions of their props: no hooks, state or effects. ${(error as Error).message}`,
        );
      }
      return visit(rendered);
    }
    throw new Error(
      `flyck: <${String(element.type)}> can't draw in a widget or a notification view. Use the layout primitives: VStack, HStack, Text, Gauge, ProgressView, Spacer, Link (widgets) and Image (notifications).`,
    );
  };
  return visit(node);
}

/** The text of `Text`'s children: strings and numbers joined, with nested fragments and arrays. */
function textOf(children: ReactNode): string {
  if (children === null || children === undefined || typeof children === "boolean") return "";
  if (typeof children === "string" || typeof children === "number") return String(children);
  if (Array.isArray(children)) return children.map(textOf).join("");
  if (isValidElement(children) && children.type === Fragment) {
    return textOf((children.props as { children?: ReactNode }).children);
  }
  throw new Error("flyck: <Text> takes strings and numbers only.");
}
