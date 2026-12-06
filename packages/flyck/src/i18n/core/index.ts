// Runtime-safe core. Tooling imports catalog parsing from ./parse.ts, the
// FormatJS validator from ./icu.ts, and filesystem helpers from ./files.ts.
export * from "./types";

export { messageId, collectSourceMessages } from "./identity";

export type { CollectedMessage, IdentityCollision } from "./identity";

export { emptySourceCatalog, emptyTargetCatalog } from "./catalog";

export { ReconcileCollisionError, reconcileCatalogs } from "./reconcile";

export type { ReconcileInput, ReconcileReport } from "./reconcile";
