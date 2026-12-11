// Tooling-only: the single writer for an app's catalogs, shared by the build plugin and the CLI.
// Transforms never call this.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { glob, readFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { matchesGlob } from "node:path/posix";
import { readCatalogSnapshot, type CatalogSnapshot, writeCatalogs } from "../core/catalog-io";
import { encodeCatalog, sameCatalog } from "../core/storage";
import { validateCatalogs, type IcuIssue } from "../core/icu";
import { reconcileCatalogs, type ReconcileReport } from "../core/reconcile";
import type { ExtractedMessage, SourceCatalog } from "../core/types";
import type { Diagnostic } from "../extract/diagnostics";
import { extract } from "../extract/extract";
import { declaredUsageStrings } from "flyck/cli-kit";
import type { I18nConfig } from "../config";

export interface CoordinatorInput {
  /** Absolute app root; include globs and catalogsDir are relative to it. */
  readonly root: string;
  readonly options: I18nConfig;
}

export interface CatalogFile {
  readonly locale: string;
  /** Absolute path. */
  readonly path: string;
  /** Root-relative POSIX path for messages. */
  readonly name: string;
  /** Source only: the old `<sourceLocale>.po`, read until extraction replaces it with the template. */
  readonly legacyPath?: string;
}

/** The default locale's catalog: a gettext template, with the text in msgid and empty msgstr. */
export const SOURCE_CATALOG = "messages.pot";

/** The source catalog's snapshot, falling back to a not-yet-migrated `<sourceLocale>.po`. */
export function readSourceSnapshot(file: CatalogFile): CatalogSnapshot<SourceCatalog> {
  const snapshot = readCatalogSnapshot(file.path, true);

  if (snapshot.text !== undefined || file.legacyPath === undefined || !existsSync(file.legacyPath)) return snapshot;
  // No text: the template does not exist yet, so extraction writes it.
  return { catalog: readCatalogSnapshot(file.legacyPath, true).catalog, text: undefined };
}

export interface CoordinatorResult {
  readonly report: ReconcileReport;
  /** Unsupported author shapes and syntax errors, with file and line. */
  readonly diagnostics: readonly Diagnostic[];
  /** Failures that block writes (extract) or fail validation (check). */
  readonly problems: readonly string[];
  /** ICU findings in translations; non-blocking during extract. */
  readonly warnings: readonly string[];
  /** Root-relative catalog paths replaced by this run. */
  readonly written: readonly string[];
  /** Absolute paths of every included source file the scan read. */
  readonly sources: readonly string[];
}

const EMPTY_REPORT: ReconcileReport = {
  added: [],
  changed: [],
  obsolete: [],
  restored: [],
};

/**
 * Shared with the transform filter: `@flyck/i18n` for `useT()`, and `flyck` for the
 * `{ t }` argument of route option functions.
 */
export const TRANSLATOR_IMPORT = /["'](?:flyck|@flyck\/i18n)["']/;

const posix = (path: string) => path.split(sep).join("/");

export function catalogFiles(root: string, options: I18nConfig) {
  const file = (locale: string, base: string): CatalogFile => {
    const path = resolve(root, options.catalogsDir, base);

    return { locale, path, name: posix(relative(root, path)) };
  };

  return {
    source: {
      ...file(options.sourceLocale, SOURCE_CATALOG),
      legacyPath: resolve(root, options.catalogsDir, `${options.sourceLocale}.po`),
    },
    targets: options.locales
      .filter((locale) => locale !== options.sourceLocale)
      .map((locale) => file(locale, `${locale}.po`)),
  };
}

/** True when a root-relative POSIX path matches one of the include globs. */
export const included = (options: I18nConfig, file: string) =>
  options.include.some((pattern) => matchesGlob(file, pattern));

export function createCoordinator({ root, options }: CoordinatorInput) {
  const files = catalogFiles(root, options);
  let queue: Promise<unknown> = Promise.resolve();
  let pending: Promise<CoordinatorResult> | undefined;
  // Extraction per file, keyed by a digest of its contents: a save re-extracts only what changed.
  const extracted = new Map<string, { hash: string; result: ReturnType<typeof extract> | undefined }>();

  // Every read-plan-write runs strictly after the previous one settles.
  const serial = <T>(task: () => Promise<T>) => {
    const run = queue.then(task);
    queue = run.catch(() => undefined);

    return run;
  };

  /** Extracts every included original source file; never transformed input. */
  async function scan() {
    const paths = new Set<string>();

    for (const pattern of options.include)
      for await (const entry of glob(pattern, {
        cwd: root,
        withFileTypes: true,
      }))
        if (entry.isFile()) paths.add(posix(relative(root, join(entry.parentPath, entry.name))));
    const messages: ExtractedMessage[] = [];
    const diagnostics: Diagnostic[] = [];

    for (const file of extracted.keys()) if (!paths.has(file)) extracted.delete(file);

    for (const file of [...paths].sort()) {
      const code = await readFile(join(root, file), "utf8");
      const hash = createHash("sha1").update(code).digest("base64");
      let cached = extracted.get(file);

      if (cached?.hash !== hash) {
        // Only modules importing a translator entry can hold messages.
        cached = { hash, result: TRANSLATOR_IMPORT.test(code) ? extract(code, file) : undefined };
        extracted.set(file, cached);
      }
      const { result } = cached;

      if (result === undefined) continue;
      messages.push(...result.messages);
      diagnostics.push(...result.diagnostics);
    }

    // The usage strings app.json declares are translated from the catalogs too.
    for (const message of declaredUsageStrings(root)) messages.push({ message, location: "app.json" });

    return {
      messages,
      diagnostics,
      sources: [...paths].map((file) => join(root, file)),
    };
  }

  async function plan() {
    const { messages, diagnostics, sources } = await scan();
    const problems: string[] = [];

    const parse = <T>(file: CatalogFile, parser: () => T) => {
      try {
        return parser();
      } catch (error) {
        problems.push(`${file.name}: ${error instanceof Error ? error.message : String(error)}`);
      }
    };

    const sourceSnapshot = parse(files.source, () => readSourceSnapshot(files.source));

    const source = sourceSnapshot?.catalog;

    const targets = files.targets.map((file) => {
      const snapshot = parse(file, () => readCatalogSnapshot(file.path, false));

      return { file, snapshot, catalog: snapshot?.catalog };
    });

    if (source && source.locale !== files.source.locale)
      problems.push(`${files.source.name}: Catalog locale does not match configuration`);

    for (const target of targets) {
      if (target.catalog && target.catalog.locale !== target.file.locale)
        problems.push(`${target.file.name}: Catalog locale does not match configuration`);
    }

    if (problems.length) return { diagnostics, problems, warnings: [], report: EMPTY_REPORT, sources };

    let next: SourceCatalog | undefined;
    let report = EMPTY_REPORT;

    const outputs: {
      file: CatalogFile;
      text: string | undefined;
      next: string;
    }[] = [];

    const encodedOutputs = (
      file: CatalogFile,
      catalog: Parameters<typeof encodeCatalog>[0],
      snapshot: CatalogSnapshot<Parameters<typeof encodeCatalog>[0]> | undefined,
    ) => {
      return [{ file, text: snapshot?.text, next: encodeCatalog(catalog) }];
    };

    const issues: IcuIssue[] = [];

    try {
      for (const target of targets.length ? targets : [undefined]) {
        const result = reconcileCatalogs({
          sourceLocale: options.sourceLocale,
          targetLocale: target?.file.locale ?? options.sourceLocale,
          extracted: messages,
          source,
          target: target?.catalog,
        });

        next ??= result.source;
        report = result.report;
        issues.push(...validateCatalogs(result.source, result.target));

        if (target) outputs.push(...encodedOutputs(target.file, result.target, target.snapshot));
      }
    } catch (error) {
      problems.push(error instanceof Error ? error.message : String(error));

      return {
        diagnostics,
        problems,
        warnings: [],
        report: EMPTY_REPORT,
        sources,
      };
    }

    // Commit source last so interrupted target writes retry against the old wording.
    outputs.push(...encodedOutputs(files.source, next!, sourceSnapshot));
    const english = issues.filter((issue) => issue.code === "invalid-source");
    // One English failure appears once per target; report it once.
    problems.push(...new Set(english.map((issue) => issue.message)));

    const warnings = [...new Set(issues.flatMap((issue) => (issue.code !== "invalid-source" ? [issue.message] : [])))];

    return {
      diagnostics,
      problems,
      warnings,
      report,
      sources,
      outputs,
      source,
      next: next!,
    };
  }

  /** Development and `extract`: full rescan, reconcile, atomic writes. */
  const extractCatalogs = () =>
    serial(async (): Promise<CoordinatorResult> => {
      const { outputs, ...result } = await plan();

      const changed = result.problems.length
        ? []
        : (outputs ?? []).filter((output) => !sameCatalog(output.text, output.next));

      if (changed.length) mkdirSync(resolve(root, options.catalogsDir), { recursive: true });

      if (!result.problems.length)
        writeCatalogs(
          resolve(root, options.catalogsDir),
          changed.map((output) => ({
            path: output.file.path,
            before: output.text,
            next: output.next,
          })),
        );

      // The template replaces the old source catalog once it exists.
      const { legacyPath } = files.source;
      if (!result.problems.length && legacyPath && existsSync(files.source.path) && existsSync(legacyPath))
        rmSync(legacyPath);

      return {
        report: result.report,
        diagnostics: result.diagnostics,
        problems: result.problems,
        warnings: result.warnings,
        written: changed.map((output) => output.file.name),
        sources: result.sources,
      };
    });

  return {
    root,
    options,
    files,
    extract: extractCatalogs,
    /** Coalesces bursts: callers before the queued run starts share it. */
    schedule() {
      pending ??= serial(async () => {
        pending = undefined;
      }).then(extractCatalogs);

      return pending;
    },
    /** Waits for every queued run, ignoring their failures. */
    settled: () => queue.then(() => undefined),
    /** Production build and `check`: validates committed bytes, never writes. */
    check: () =>
      serial(async (): Promise<CoordinatorResult> => {
        const { outputs, source, next, ...result } = await plan();
        const problems = [...result.problems, ...result.warnings];

        for (const output of outputs ?? []) {
          if (output.text === undefined) problems.push(`${output.file.name} is missing; run extraction in development`);
          else if (!sameCatalog(output.text, output.next))
            problems.push(`${output.file.name} has drifted from the source scan; run extraction in development`);
        }

        const missing = Object.entries(next?.messages ?? {}).filter(
          ([id, record]) => record.state === "active" && source?.messages[id]?.state !== "active",
        );

        if (missing.length)
          problems.unshift(
            `${files.source.name} is missing English ids: ${missing
              .map(([id, record]) => `${id} (${record.locations.join(", ")})`)
              .join("; ")}`,
          );

        return { ...result, problems, warnings: [], written: [] };
      }),
  };
}

export type Coordinator = ReturnType<typeof createCoordinator>;
