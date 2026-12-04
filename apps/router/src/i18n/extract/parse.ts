import { parseSync, type ESTree } from "rolldown/utils";
import { position, type Diagnostic } from "./diagnostics";

export class SourceParseError extends SyntaxError {
  readonly diagnostics: readonly Diagnostic[];
  constructor(diagnostics: readonly Diagnostic[]) {
    super(diagnostics.map((error) => error.reason).join("\n"));
    this.diagnostics = diagnostics;
  }
}

/** Public Vite parser; callers may supply the same unmodified Program to extract. */
export function parseSource(code: string, file: string): ESTree.Program {
  const result = parseSync(file, code);

  if (result.errors.length)
    throw new SourceParseError(
      result.errors.map((error) => ({
        file,
        ...position(code, error.labels[0]?.start ?? 0),
        reason: error.message,
      })),
    );

  return result.program;
}
