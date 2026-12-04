import MagicString from "magic-string";
import type { ESTree } from "rolldown/utils";
import { COMPILED_ID_OPTION } from "../core/types";

export interface RewriteCall {
  readonly node: ESTree.CallExpression;
  readonly id: string;
  readonly options?: ESTree.ObjectExpression;
  readonly compiled?: boolean;
}

export function rewrite(code: string, file: string, calls: readonly RewriteCall[], production = false) {
  const output = new MagicString(code);

  for (const call of calls) {
    if (production) {
      const first = call.node.arguments[0]!;
      output.overwrite(first.start, first.end, JSON.stringify(call.id));
      output.appendLeft(call.node.callee.end, ".id");
      const third = call.node.arguments[2];

      if (third) {
        const second = call.node.arguments[1]!;
        output.remove(second.end, third.end);
      }

      continue;
    }

    if (call.compiled) continue;
    const property = `${COMPILED_ID_OPTION}: ${JSON.stringify(call.id)}`;

    if (call.options) {
      // Insert before the first property, retaining comments and trailing commas.
      output.appendLeft(call.options.start + 1, `${property}${call.options.properties.length ? ", " : ""}`);
    } else {
      const last = call.node.arguments.at(-1)!;
      // Insert after the last argument, before any existing trailing comma/comment.
      output.appendLeft(last.end, `${call.node.arguments.length === 1 ? ", undefined" : ""}, { ${property} }`);
    }
  }

  return {
    code: output.toString(),
    map: output.generateMap({
      source: file,
      includeContent: true,
      hires: true,
    }),
  };
}
