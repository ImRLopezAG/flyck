export interface Diagnostic {
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly reason: string;
}

/** One-based line and UTF16 column, matching source spans from Vite. */
export function position(code: string, offset: number) {
  const prefix = code.slice(0, offset);

  return {
    line: prefix.split("\n").length,
    column: offset - prefix.lastIndexOf("\n"),
  };
}
