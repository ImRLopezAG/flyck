/** One call site found by extraction. */
export interface ExtractedMessage {
  readonly message: string;
  readonly id?: string;
  readonly description?: string;
  readonly location: string;
}

export interface SourceRecord {
  readonly message: string;
  readonly explicitId?: string;
  readonly description?: string;
  readonly locations: readonly string[];
  readonly state: "active" | "obsolete";
}

export interface TargetRecord {
  readonly source: string;
  readonly message: string;
  readonly description?: string;
  readonly locations: readonly string[];
  readonly obsolete: boolean;
  readonly fuzzy: boolean;
}

export interface SourceCatalog {
  readonly locale: string;
  readonly messages: Readonly<Record<string, SourceRecord>>;
}

export interface TargetCatalog {
  readonly locale: string;
  readonly messages: Readonly<Record<string, TargetRecord>>;
}

/** Internal compiler/runtime handshake; excluded from public author options. */
export const COMPILED_ID_OPTION = "__flyckId";

/**
 * Prefixes the English text a target catalog ships for an id it has no translation of. Kept apart
 * from the translations so the text is formatted with the source locale's rules, and so flyck's
 * built-in translations win over it.
 */
export const FALLBACK_PREFIX = "\u0000";
