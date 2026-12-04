import { relative } from "node:path";
import type { Plugin } from "rolldown";
import { SCRIPT_TYPES, walk, type AstNode } from "./walk";

const STUB = "\0nitro-router:platform-only?";

/**
 * Fails a build that still uses the other platform's components after dead-code elimination.
 * Imports of `nitro-router/ui/ios` in an Android bundle (and `nitro-router/ui/android` in an
 * iOS one) point at a stub whose exports are side-effect free, so an import behind
 * `Platform.OS` disappears with its dead branch; a stub that survives into the bundle names
 * the importing file.
 */
export function platformImportGuard(root: string, platform: "ios" | "android"): Plugin {
  const other = platform === "ios" ? "android" : "ios";
  const otherPackage = `nitro-router/ui/${other}`;
  return {
    name: "nitro-router:platform-import-guard",
    transform: {
      filter: { code: otherPackage, moduleType: [...SCRIPT_TYPES] },
      handler(code, id, meta) {
        const program = this.parse(code, { lang: meta.moduleType as (typeof SCRIPT_TYPES)[number] });
        const sources: AstNode[] = [];
        const names = new Set<string>();
        walk(program as unknown as AstNode, (node) => {
          const isModuleDeclaration =
            node.type === "ImportDeclaration" ||
            node.type === "ExportNamedDeclaration" ||
            node.type === "ExportAllDeclaration" ||
            node.type === "ImportExpression";
          const source = node.source as AstNode | null | undefined;
          if (!isModuleDeclaration || source?.type !== "Literal" || source.value !== otherPackage) return;
          sources.push(source);
          for (const specifier of (node.specifiers as AstNode[] | undefined) ?? []) {
            const name = (specifier.type === "ExportSpecifier" ? specifier.local : specifier.imported) as
              | AstNode
              | undefined;
            const value = name?.type === "Identifier" ? name.name : name?.value;
            if (typeof value === "string" && value !== "default") names.add(value);
          }
        });
        if (sources.length === 0) return null;
        const stub = JSON.stringify(
          `${STUB}${new URLSearchParams({ file: relative(root, id), names: [...names].join(",") }).toString()}`,
        );
        let output = code;
        for (const source of sources.sort((a, b) => b.start - a.start)) {
          output = output.slice(0, source.start) + stub + output.slice(source.end);
        }
        return { code: output };
      },
    },
    resolveId(source) {
      return source.startsWith(STUB) ? { id: source, moduleSideEffects: false } : null;
    },
    load(id) {
      if (!id.startsWith(STUB)) return null;
      // Plain objects are side-effect free, so each export is only kept when something uses it.
      const names = new URLSearchParams(id.slice(STUB.length)).get("names") ?? "";
      const exports = names
        .split(",")
        .filter((name) => name !== "")
        .map((name, index) => `const stub${index} = {};\nexport { stub${index} as ${JSON.stringify(name)} };`);
      return [...exports, "export default {};"].join("\n");
    },
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk") continue;
        for (const [id, module] of Object.entries(chunk.modules)) {
          if (!id.startsWith(STUB) || module.renderedLength === 0) continue;
          const file = new URLSearchParams(id.slice(STUB.length)).get("file");
          this.error(
            `${file} imports ${otherPackage}, which has no ${platform} build. Import it from a ` +
              `.${other}.tsx file or behind Platform.OS === "${other}".`,
          );
        }
      }
    },
  };
}
