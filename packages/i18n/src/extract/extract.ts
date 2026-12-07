import type { ESTree } from "rolldown/utils";
import { messageId } from "../core/identity";
import { COMPILED_ID_OPTION, type ExtractedMessage } from "../core/types";
import { analyzeBindings, unwrap } from "./bindings";
import { position, type Diagnostic } from "./diagnostics";
import { parseSource, SourceParseError } from "./parse";
import { rewrite, type RewriteCall } from "./rewrite";

interface AuthorMetadata {
  id?: string;
  description?: string;
}

// Oxc uses the same Literal discriminant for strings, numbers, booleans and regexes.
function stringLiteral(node: ESTree.Node): node is ESTree.StringLiteral {
  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- Vite's public AST requires value narrowing to distinguish literal kinds.
  return node.type === "Literal" && typeof node.value === "string";
}

/**
 * Tooling-only API. Supplied Programs must describe these exact source bytes.
 * Locations refer to this input; only a full original-source scan owns catalogs.
 */
export function extract(code: string, file: string, program?: ESTree.Program, production = false) {
  const messages: ExtractedMessage[] = [];
  const diagnostics: Diagnostic[] = [];
  const rewrites: RewriteCall[] = [];

  const diagnostic = (node: ESTree.Node, reason: string) =>
    diagnostics.push({ file, ...position(code, node.start), reason });

  let ast: ESTree.Program;

  try {
    ast = program ?? parseSource(code, file);
  } catch (error) {
    if (error instanceof SourceParseError) diagnostics.push(...error.diagnostics);
    else throw error;

    return { ...rewrite(code, file, []), messages, diagnostics };
  }

  const bindings = analyzeBindings(ast);

  for (const issue of bindings.issues) diagnostic(issue.node, issue.reason);

  for (const node of bindings.calls) {
    const first = node.arguments[0];

    if (
      node.optional ||
      node.arguments.length < 1 ||
      node.arguments.length > 3 ||
      node.arguments.some((arg) => arg.type === "SpreadElement")
    ) {
      diagnostic(node, "Translator requires one to three non-spread arguments and a direct call");
      continue;
    }

    if (!first || first.type === "SpreadElement") continue;
    const literal = unwrap(first);

    if (!stringLiteral(literal)) {
      diagnostic(first, "Message must be a literal English string; templates and computed strings are unsupported");
      continue;
    }

    const third = node.arguments[2];
    let options: ESTree.ObjectExpression | undefined;
    let id: string | undefined;
    let description: string | undefined;
    let compiled: string | undefined;
    let invalid = false;

    if (third) {
      if (third.type !== "SpreadElement") {
        const value = unwrap(third);

        if (value.type === "ObjectExpression") options = value;
      }

      if (!options) {
        diagnostic(third, "Options must be a literal object with literal id/description");
        continue;
      }

      const seen = new Set<string>();

      for (const property of options.properties) {
        if (property.type !== "Property" || property.computed || property.method || property.kind !== "init") {
          diagnostic(property, "Options cannot contain spreads, computed properties, methods or accessors");
          invalid = true;
          continue;
        }

        const name =
          property.key.type === "Identifier"
            ? property.key.name
            : stringLiteral(property.key)
              ? property.key.value
              : undefined;

        const value = unwrap(property.value);

        if (
          name === undefined ||
          !["id", "description", COMPILED_ID_OPTION].includes(name) ||
          seen.has(name) ||
          !stringLiteral(value)
        ) {
          diagnostic(property, "Options require unique literal string id/description or the internal compiled ID");
          invalid = true;
          continue;
        }

        seen.add(name);

        if (name === "id") id = value.value;
        else if (name === "description") description = value.value;
        else compiled = value.value;
      }
    }

    if (invalid) continue;
    const metadata: AuthorMetadata = {};

    if (id !== undefined) metadata.id = id;

    if (description !== undefined) metadata.description = description;

    const record: ExtractedMessage = {
      message: literal.value,
      location: `${file}:${position(code, node.start).line}`,
      ...metadata,
    };

    const key = messageId(record);

    if (compiled !== undefined && compiled !== key) {
      diagnostic(third!, "Compiled ID does not match the English literal and explicit ID");
      continue;
    }

    messages.push(record);
    rewrites.push({ node, id: key, options, compiled: compiled !== undefined });
  }

  diagnostics.sort((a, b) => a.line - b.line || a.column - b.column || a.reason.localeCompare(b.reason));

  return { ...rewrite(code, file, rewrites, production), messages, diagnostics };
}
