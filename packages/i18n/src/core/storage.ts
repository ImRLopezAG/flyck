// Tooling-only PO codec. Runtime bundles receive projected dictionaries.
import { po, type GetTextTranslations, type GetTextTranslation } from "gettext-parser";
import { compare } from "./identity";
import { CatalogFormatError, rejectReservedIds } from "./parse";
import type { SourceCatalog, TargetCatalog, SourceRecord, TargetRecord } from "./types";

export function encodeCatalog(catalog: SourceCatalog | TargetCatalog): string {
  rejectReservedIds(Object.keys(catalog.messages));

  const table: GetTextTranslations = {
    charset: "utf-8",
    headers: {
      Language: catalog.locale,
      "X-Generator": "flyck",
      "X-Message-Key": "msgctxt",
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Transfer-Encoding": "8bit",
    },
    translations: Object.create(null),
    obsolete: Object.create(null),
  };

  const records: Readonly<Record<string, SourceRecord | TargetRecord>> = catalog.messages;

  for (const [id, record] of Object.entries(records).sort(([a], [b]) => compare(a, b))) {
    const target = "source" in record;

    const entry: GetTextTranslation = {
      msgctxt: id,
      msgid: target ? record.source : record.message,
      // The source catalog is a template: msgid holds the text, msgstr stays empty.
      msgstr: [target ? record.message : ""],
      comments: {
        extracted: record.description,
        reference: [...new Set(record.locations.map((location) => location.replace(/:\d+$/, "")))]
          .sort(compare)
          .join("\n"),
        flag: target && record.fuzzy ? "fuzzy" : undefined,
      },
    };

    const section = (target ? record.obsolete : record.state === "obsolete") ? table.obsolete! : table.translations;

    section[id] = Object.create(null);
    section[id]![entry.msgid] = entry;
  }

  return po
    .compile(table, {
      foldLength: 0,
      sort: (a, b) => compare(a.msgctxt ?? "", b.msgctxt ?? ""),
    })
    .toString("utf8");
}

export function decodeCatalog(text: string, source: true): SourceCatalog;
export function decodeCatalog(text: string, source: false): TargetCatalog;
export function decodeCatalog(text: string, source: boolean): SourceCatalog | TargetCatalog;
export function decodeCatalog(text: string, source: boolean): SourceCatalog | TargetCatalog {
  try {
    const table = po.parse(text, { validation: true, defaultCharset: "utf-8" });
    const sources: Record<string, SourceRecord> = {};
    const targets: Record<string, TargetRecord> = {};
    const seen = new Set<string>();

    for (const [section, obsolete] of [
      [table.translations, false],
      [table.obsolete ?? {}, true],
    ] as const) {
      rejectReservedIds(Object.keys(section));

      for (const [id, entries] of Object.entries(section)) {
        for (const entry of Object.values(entries)) {
          if (!id && !entry.msgid) continue;

          if (!id) throw new Error("Every message requires msgctxt");

          if (seen.has(id)) throw new Error(`Message ID collision: ${id}`);

          if (entry.msgid_plural || entry.msgstr.length !== 1) throw new Error(`Use ICU plurals in msgid: ${id}`);
          seen.add(id);

          const metadata = {
            description: entry.comments?.extracted,
            locations: entry.comments?.reference?.split(/\s+/).filter(Boolean) ?? [],
          };

          sources[id] = {
            message: entry.msgid,
            ...metadata,
            state: obsolete ? "obsolete" : "active",
          };
          targets[id] = {
            source: entry.msgid,
            message: entry.msgstr[0] ?? "",
            ...metadata,
            obsolete,
            fuzzy: entry.comments?.flag?.split(/[,\s]+/).includes("fuzzy") ?? false,
          };
        }
      }
    }

    const locale = table.headers?.Language;

    if (!locale) throw new Error("Missing Language header");

    return source ? { locale, messages: sources } : { locale, messages: targets };
  } catch (error) {
    throw new CatalogFormatError(`Invalid PO catalog: ${String(error)}`);
  }
}

export const parseSourceCatalog = (text: string) => decodeCatalog(text, true);

export const parseTargetCatalog = (text: string) => decodeCatalog(text, false);

/** Formatting alone does not constitute catalog drift. */
export function sameCatalog(left: string | undefined, right: string): boolean {
  if (left === undefined) return false;
  // `right` is freshly encoded, so identical bytes need no parse.
  if (left === right) return true;

  try {
    if (po.parse(left).headers["X-Message-Key"] !== "msgctxt") return false;

    return encodeCatalog(decodeCatalog(left, false)) === encodeCatalog(decodeCatalog(right, false));
  } catch {
    return false;
  }
}
