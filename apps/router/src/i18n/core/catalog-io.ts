import { existsSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { writeFileAtomic } from "./files";
import { decodeCatalog } from "./storage";
import type { SourceCatalog, TargetCatalog } from "./types";

export const readOptional = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : undefined);

export interface CatalogSnapshot<Catalog> {
  readonly catalog: Catalog | undefined;
  readonly text: string | undefined;
}

export function readCatalogSnapshot(path: string, source: true): CatalogSnapshot<SourceCatalog>;
export function readCatalogSnapshot(path: string, source: false): CatalogSnapshot<TargetCatalog>;
export function readCatalogSnapshot(path: string, source: boolean): CatalogSnapshot<SourceCatalog | TargetCatalog>;
export function readCatalogSnapshot(path: string, source: boolean) {
  const text = readOptional(path);

  return {
    text,
    catalog: text === undefined ? undefined : decodeCatalog(text, source),
  };
}

export function readCatalog(path: string, source: true): SourceCatalog | undefined;
export function readCatalog(path: string, source: false): TargetCatalog | undefined;
export function readCatalog(path: string, source: boolean): SourceCatalog | TargetCatalog | undefined;
export function readCatalog(path: string, source: boolean) {
  return readCatalogSnapshot(path, source).catalog;
}

export interface CatalogWrite {
  path: string;
  before: string | undefined;
  next: string;
}

/** Each locale is one atomic file; compare all snapshots before writing. */
export function writeCatalogs(
  directory: string,
  outputs: readonly CatalogWrite[],
  dependencies: readonly { path: string; before: string | undefined }[] = [],
) {
  for (const output of [...outputs, ...dependencies]) {
    if (dirname(output.path) !== directory) throw new Error("Catalog writes must share one directory");

    if (readOptional(output.path) !== output.before)
      throw new Error(
        "Catalogs changed while the provider was running; no translations were written. Review the catalogs and retry.",
      );
  }

  for (const output of outputs) if (output.before !== output.next) writeFileAtomic(output.path, output.next);
}
