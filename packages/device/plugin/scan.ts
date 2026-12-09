import { parseSync, Visitor, type ESTree } from "rolldown/utils";

/**
 * Every runtime module request in one source file, read from a real parse (rolldown's oxc parser), so
 * comments, strings, `import type`, `import { type X }` and `export type` never count. `file` picks the
 * dialect (`.tsx`, `.ts`, `.js`...). A file that does not parse yields what the parser recovered.
 *
 * Each request is the specifier with the runtime names it takes: a list of imported or re-exported
 * names, `"*"` for a namespace or default import, `export *`, `import()` or `require()`, or an empty
 * list for a side-effect `import "x"`.
 */
export function moduleRequests(code: string, file: string): { specifier: string; names: string[] | "*" }[] {
  const requests: { specifier: string; names: string[] | "*" }[] = [];
  const literal = (node: ESTree.Node | null | undefined) =>
    node?.type === "Literal" && typeof node.value === "string" ? node.value : undefined;
  const nameOf = (node: ESTree.ModuleExportName) => (node.type === "Literal" ? String(node.value) : node.name);
  const { program } = parseSync(file, code);
  new Visitor({
    ImportDeclaration(node) {
      if (node.importKind === "type") return;
      const specifiers = node.specifiers.filter((s) => !(s.type === "ImportSpecifier" && s.importKind === "type"));
      // An import whose names are all types loads nothing; a bare `import "x"` loads the module.
      if (node.specifiers.length > 0 && specifiers.length === 0) return;
      const names = specifiers.some((s) => s.type !== "ImportSpecifier")
        ? "*"
        : specifiers.map((s) => nameOf((s as ESTree.ImportSpecifier).imported));
      requests.push({ specifier: node.source.value, names });
    },
    ExportNamedDeclaration(node) {
      if (node.source === null || node.source === undefined || node.exportKind === "type") return;
      const specifiers = node.specifiers.filter((s) => s.exportKind !== "type");
      if (specifiers.length > 0)
        requests.push({ specifier: node.source.value, names: specifiers.map((s) => nameOf(s.local)) });
    },
    ExportAllDeclaration(node) {
      if (node.exportKind !== "type") requests.push({ specifier: node.source.value, names: "*" });
    },
    ImportExpression(node) {
      const specifier = literal(node.source);
      if (specifier !== undefined) requests.push({ specifier, names: "*" });
    },
    CallExpression(node) {
      if (node.callee.type !== "Identifier" || node.callee.name !== "require") return;
      const specifier = literal(node.arguments[0]);
      if (specifier !== undefined) requests.push({ specifier, names: "*" });
    },
  }).visit(program);
  return requests;
}
