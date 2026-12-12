import { highlightHast } from "fumadocs-core/highlight";
import { transformerTwoslash } from "fumadocs-twoslash";
import { describe, expect, test } from "vite-plus/test";
import { isAny, twoslashOptions } from "../twoslash.config.mjs";

type Root = Awaited<ReturnType<typeof highlightHast>>;
type Node = Root | Root["children"][number];

const text = (node: Node): string =>
  node.type === "text" ? node.value : "children" in node ? node.children.map(text).join("") : "";

const className = (node: Node) =>
  node.type === "element" ? [node.properties.className ?? node.properties.class ?? []].flat().join(" ") : "";

/** The type in each hover popup of a code block, by identifier. Filtering is off, so `any` hovers stay. */
async function hovers(code: string) {
  const transformer = transformerTwoslash({ twoslashOptions: { ...twoslashOptions, filterNode: undefined } });
  const tree = await highlightHast(code, {
    lang: "tsx",
    theme: "github-dark",
    transformers: [transformer],
    meta: { __raw: "twoslash" },
  });
  const found = new Map<string, string>();
  const walk = (node: Node) => {
    if (node.type !== "element" && node.type !== "root") return;
    if (className(node).includes("twoslash-hover")) {
      const trigger = node.children.find((child) => child.type === "element" && child.tagName === "PopupTrigger");
      const popup = (function find(child: Node): Node | undefined {
        if (child.type === "element" && child.tagName === "code") return child;
        return "children" in child ? child.children.map(find).find(Boolean) : undefined;
      })(node);
      if (trigger && popup) found.set(text(trigger).trim(), text(popup));
      return;
    }
    node.children.forEach(walk);
  };
  walk(tree);
  return found;
}

describe("twoslash", () => {
  test("imports from flyck, Nitro UI, TanStack and workspace packages resolve to real types", async () => {
    const found = await hovers(`import { createRootRouteWithContext } from "flyck";
import { Text } from "nitro-ui-renderer";
import type { AnyRouter } from "@tanstack/router-core";
import { Button } from "@flyck/ui";
import { useVoiceRecorder } from "@flyck/device/audio";
`);
    expect(found.get("createRootRouteWithContext")).toMatch(/^function createRootRouteWithContext</);
    expect(found.get("Text")).toBe('const Text: HostComponent<"Text">');
    expect(found.get("AnyRouter")).toMatch(/^type AnyRouter = RouterCore</);
    expect(found.get("Button")).toMatch(/^function Button</);
    expect(found.get("useVoiceRecorder")).toMatch(/^function useVoiceRecorder\(/);
  });

  test("a snippet's file route is typed from its path", async () => {
    const found = await hovers(`import { createFileRoute } from "flyck";
export const Route = createFileRoute("/_tabs/b/$id")({ loader: ({ params }) => params.id });
`);
    expect(found.get("Route")).toContain('"/_tabs/b/$id"');
    expect(found.get("params")).toContain("id: string");
  });

  test("hovers whose whole type is `any` are dropped", () => {
    expect(isAny("const id: any")).toBe(true);
    expect(isAny("(property) unknown: any")).toBe(true);
    expect(isAny("const id: string")).toBe(false);
    expect(isAny("params: { id: any }")).toBe(false);
  });
});
