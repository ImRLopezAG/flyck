import type { SourceCatalog, TargetCatalog } from "./types";

export function emptySourceCatalog(locale: string): SourceCatalog {
  return { locale, messages: {} };
}

export function emptyTargetCatalog(locale: string): TargetCatalog {
  return { locale, messages: {} };
}
