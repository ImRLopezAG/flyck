const REACT_ROUTER = /(["'])@tanstack\/react-router\1/g;

/** Points the generated tree's imports and module declarations at nitro-router. */
export function rewriteImports(code: string): string {
  return code.replace(REACT_ROUTER, (_match, quote: string) => `${quote}nitro-router${quote}`);
}
