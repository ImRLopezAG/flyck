const REACT_ROUTER = /(["'])@tanstack\/react-router\1/g;

/** Points the generated tree's imports and module declarations at flyck. */
export function rewriteImports(code: string): string {
  return code.replace(REACT_ROUTER, (_match, quote: string) => `${quote}flyck${quote}`);
}
