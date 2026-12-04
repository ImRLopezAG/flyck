/** An ESTree node as the bundler's parser returns it. */
export interface AstNode {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}

function isNode(value: unknown): value is AstNode {
  return typeof value === "object" && value !== null && typeof (value as AstNode).type === "string";
}

/** Visits every node below `node`, parents first. */
export function walk(node: AstNode, visit: (node: AstNode) => void) {
  visit(node);
  for (const key in node) {
    const value = node[key];
    if (Array.isArray(value)) {
      for (const item of value) if (isNode(item)) walk(item, visit);
    } else if (isNode(value)) {
      walk(value, visit);
    }
  }
}

/** The packages that hold nitro-router's native UI components. */
export const UI_PACKAGES = ["nitro-router/ui", "nitro-router/ui/ios", "nitro-router/ui/android"];

/** Module types the transforms parse; everything else passes through. */
export const SCRIPT_TYPES = ["js", "jsx", "ts", "tsx"] as const;
