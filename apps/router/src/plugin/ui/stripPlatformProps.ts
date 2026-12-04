import type { Plugin } from "rolldown";
import { SCRIPT_TYPES, UI_PACKAGES, walk, type AstNode } from "./walk";

/**
 * Removes the other platform's prop object from nitro-router UI components, so
 * `<Button ios={{ ... }} />` ships no `ios` options in an Android bundle and the reverse.
 * Only elements whose component is imported from `nitro-router/ui` (or its platform entries)
 * are touched; an app component's own `ios` or `android` prop is left alone.
 */
export function stripPlatformProps(platform: "ios" | "android"): Plugin {
  const other = platform === "ios" ? "android" : "ios";
  return {
    name: "nitro-router:strip-platform-props",
    transform: {
      filter: { code: "nitro-router/ui", moduleType: [...SCRIPT_TYPES] },
      handler(code, _id, meta) {
        const program = this.parse(code, { lang: meta.moduleType as (typeof SCRIPT_TYPES)[number] });
        const components = new Set<string>();
        for (const statement of program.body) {
          if (statement.type !== "ImportDeclaration" || !UI_PACKAGES.includes(statement.source.value)) continue;
          for (const specifier of statement.specifiers) components.add(specifier.local.name);
        }
        if (components.size === 0) return null;
        const removals: [number, number][] = [];
        walk(program as unknown as AstNode, (node) => {
          if (node.type !== "JSXOpeningElement" || !components.has(rootName(node.name as AstNode))) return;
          for (const attribute of node.attributes as AstNode[]) {
            if (attribute.type !== "JSXAttribute") continue;
            const name = attribute.name as AstNode;
            if (name.type === "JSXIdentifier" && name.name === other) removals.push([attribute.start, attribute.end]);
          }
        });
        if (removals.length === 0) return null;
        let output = code;
        for (const [start, end] of removals.sort((a, b) => b[0] - a[0])) {
          output = output.slice(0, start) + output.slice(end);
        }
        return { code: output };
      },
    },
  };
}

/** `Button` for `<Button>`, and `UI` for `<UI.Button>`. */
function rootName(name: AstNode): string {
  if (name.type === "JSXIdentifier") return name.name as string;
  if (name.type === "JSXMemberExpression") return rootName(name.object as AstNode);
  return "";
}
