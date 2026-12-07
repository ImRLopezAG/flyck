export class CatalogFormatError extends Error {
  override name = "CatalogFormatError";
}

export function rejectReservedIds(ids: readonly string[]) {
  for (const id of ids) {
    if (Object.hasOwn(Object.prototype, id) || id === "prototype")
      throw new CatalogFormatError(`Reserved catalog ID: ${id}`);
  }
}

export { parseSourceCatalog, parseTargetCatalog } from "./storage";
