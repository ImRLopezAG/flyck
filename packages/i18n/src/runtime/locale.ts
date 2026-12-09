import { createStore, type Store } from "flyck/store";
import type { TranslationValues } from "use-intl/core";
import type { Register } from "flyck";
import type { CatalogMessages, I18nRuntimeConfig } from "../config";
import { loadCatalog } from "./catalog";
import { createSourceTranslator, type T } from "./translator";

/** The app's locales from the generated route tree, or any string when i18n is not configured. */
export type Locale = Register extends { locales: readonly (infer L extends string)[] } ? L : string;

/** What the locale needs from the platform: flyck's native module in apps. */
export interface LocaleHost {
  /** The OS per-app language first when one is set, then the system's preferred languages, as BCP 47 tags. */
  languages(): string[];
  /** Writes the OS per-app language. */
  setLanguage(locale: string): void;
}

/** The translator: callable with a source message, plus the compiled `id` entry and the locale. */
export type Translator = T & {
  readonly id: (id: string, values?: TranslationValues) => string;
  readonly locale: Locale;
  readonly setLocale: (next: Locale) => Promise<void>;
};

const SOURCE_ONLY = { sourceLocale: "en" };

let state:
  | {
      config: I18nRuntimeConfig;
      host: LocaleHost;
      ready: Promise<void>;
      /** The locale whose start-up catalog failed to load, retried on the next use. */
      failed?: string;
    }
  | undefined;
/**
 * The translator shown now, as a store: `useSelector(localeStore, (s) => s.translator.locale)` reads
 * the locale. Wrapped in an object, since a store created from a function would compute it.
 */
export const localeStore: Store<{ translator: Translator }> = createStore<{ translator: Translator }>({
  translator: translatorFor("en", SOURCE_ONLY, {}),
});
let requested = 0;

function translatorFor(locale: string, config: Pick<I18nRuntimeConfig, "sourceLocale">, messages: CatalogMessages) {
  return Object.assign(createSourceTranslator(locale, config, messages), { locale, setLocale }) as Translator;
}

/**
 * The first of `preferred` the app ships: an exact tag, else the tag with its last subtags
 * dropped one by one (zh-Hant-TW → zh-Hant → zh), else any shipped locale of the same language.
 */
export function matchLocale(preferred: readonly string[], locales: readonly string[]): string | undefined {
  const lower = locales.map((locale) => locale.toLowerCase());
  for (const tag of preferred) {
    const parts = tag.toLowerCase().split(/[-_]/);
    for (let length = parts.length; length > 0; length--) {
      const index = lower.indexOf(parts.slice(0, length).join("-"));
      if (index !== -1) return locales[index];
    }
    const sameLanguage = lower.findIndex((locale) => locale.split(/[-_]/)[0] === parts[0]);
    if (sameLanguage !== -1) return locales[sameLanguage];
  }
  return undefined;
}

async function show(locale: string, request: number) {
  const config = state!.config;
  const messages = await loadCatalog(config, locale);
  // A later setLocale, or a new registration, has taken over.
  if (request !== requested || state?.config !== config) return;
  localeStore.setState(() => ({ translator: translatorFor(locale, config, messages) }));
}

/**
 * Registers the virtual i18n config and loads the catalog of the OS per-app language, or of the
 * source locale when the app does not ship it. flyck's entry calls it before the router
 * is created; the first load waits on `i18nReady()` before the splash fades.
 */
export function registerI18n(config: I18nRuntimeConfig | undefined, host: LocaleHost): void {
  requested++;
  if (config === undefined) {
    state = undefined;
    localeStore.setState(() => ({ translator: translatorFor("en", SOURCE_ONLY, {}) }));
    return;
  }
  const locale = matchLocale(host.languages(), config.locales) ?? config.sourceLocale;
  localeStore.setState(() => ({ translator: translatorFor(locale, config, {}) }));
  state = { config, host, ready: Promise.resolve() };
  state.ready = load(locale);
}

function load(locale: string): Promise<void> {
  const config = state!.config;
  return show(locale, requested).catch((error: unknown) => {
    if (state?.config === config) state.failed = locale;
    throw error;
  });
}

/** Resolves once the start-up catalog has loaded; at once without i18n. */
export function i18nReady(): Promise<void> {
  return state?.ready ?? Promise.resolve();
}

/** The translator for the locale shown now, the same object until the locale changes. */
export function getTranslator(): Translator {
  const failed = state?.failed;
  const current = localeStore.state.translator;
  if (failed !== undefined && failed === current.locale) {
    state!.failed = undefined;
    // The catalog reloads in the background; listeners re-render once it has.
    load(failed).catch(() => {});
  }
  return current;
}

/** Calls `onChange` after the locale changed and its catalog loaded. */
export function subscribeLocale(onChange: () => void): () => void {
  const subscription = localeStore.subscribe(() => onChange());
  return () => subscription.unsubscribe();
}

/**
 * Switches the app to `next`: loads its catalog, writes the OS per-app language, and re-renders
 * `useT()` screens and the `screen`, tab and `screenOptions` functions. Navigation is kept.
 */
export async function setLocale(next: Locale): Promise<void> {
  if (state === undefined) {
    throw new Error("setLocale needs i18n: add @flyck/i18n/plugin with its locales to app.json.");
  }
  if (!state.config.locales.includes(next)) {
    throw new Error(`"${next}" is not one of the configured locales: ${state.config.locales.join(", ")}.`);
  }
  const request = ++requested;
  await loadCatalog(state.config, next);
  if (request !== requested) return;
  state.host.setLanguage(next);
  await show(next, request);
}
