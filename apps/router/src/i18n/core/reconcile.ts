import { emptySourceCatalog, emptyTargetCatalog } from "./catalog";
import { collectSourceMessages, type IdentityCollision } from "./identity";
import type { ExtractedMessage, SourceCatalog, SourceRecord, TargetCatalog, TargetRecord } from "./types";

export class ReconcileCollisionError extends Error {
  override name = "ReconcileCollisionError";
  readonly collisions: readonly IdentityCollision[];
  constructor(collisions: readonly IdentityCollision[]) {
    super(
      `Message ID collision: ${collisions
        .map((c) => `${c.explicitId ?? c.id} (${c.locations.join(", ")})`)
        .join("; ")}`,
    );
    this.collisions = collisions;
  }
}

export interface ReconcileReport {
  readonly added: string[];
  /** Stable-id records whose English text changed. */
  readonly changed: string[];
  readonly obsolete: string[];
  /** Obsolete records re-added with identical text and their work restored. */
  readonly restored: string[];
}

export interface ReconcileInput {
  readonly sourceLocale: string;
  readonly targetLocale: string;
  readonly extracted: readonly ExtractedMessage[];
  /** Parsed committed catalogs; omit for a first run. */
  readonly source?: SourceCatalog;
  readonly target?: TargetCatalog;
}

/** Pure merge. Throws `ReconcileCollisionError` before producing any output. */
export function reconcileCatalogs(input: ReconcileInput) {
  const { messages, collisions } = collectSourceMessages(input.extracted);

  if (collisions.length) throw new ReconcileCollisionError(collisions);
  const priorSource = input.source?.messages ?? {};
  const priorTarget = input.target?.messages ?? {};

  const report: ReconcileReport = {
    added: [],
    changed: [],
    obsolete: [],
    restored: [],
  };

  const source: Record<string, SourceRecord> = {};
  const target: Record<string, TargetRecord> = {};

  for (const [id, next] of Object.entries(messages)) {
    const before = priorSource[id];
    const work = priorTarget[id];

    if (
      before &&
      ((before.explicitId !== undefined && next.explicitId !== before.explicitId) ||
        (!id.startsWith("explicit_") && before.message !== next.message))
    )
      throw new Error(`Message ID collision with retained source: ${id}`);

    // A target record for the same text, such as one translated before the source had it, is adopted.
    if (!before && work && work.source !== next.message)
      throw new Error(`Message ID collision with target-only record: ${id}`);
    source[id] = { ...next, state: "active" };

    const changed = (!!before && before.message !== next.message) || (!!work && work.source !== next.message);

    if (!before || !work) report.added.push(id);

    if (changed) report.changed.push(id);

    if (before?.state === "obsolete") report.restored.push(id);
    target[id] = {
      source: next.message,
      message: work?.message ?? "",
      description: next.description,
      locations: next.locations,
      obsolete: false,
      fuzzy: (work?.fuzzy ?? false) || (changed && !!work?.message),
    };
  }

  for (const [id, before] of Object.entries(priorSource)) {
    if (source[id]) continue;
    const work = priorTarget[id];

    if (before.state === "active") report.obsolete.push(id);
    source[id] = { ...before, locations: [], state: "obsolete" };
    target[id] = {
      source: before.message,
      message: work?.message ?? "",
      description: before.description,
      locations: [],
      obsolete: true,
      fuzzy: work?.fuzzy ?? false,
    };
  }

  for (const [id, work] of Object.entries(priorTarget)) target[id] ??= { ...work, obsolete: true, locations: [] };

  return {
    source: {
      ...emptySourceCatalog(input.sourceLocale),
      messages: source,
    },
    target: {
      ...emptyTargetCatalog(input.targetLocale),
      messages: target,
    },
    report,
  };
}
