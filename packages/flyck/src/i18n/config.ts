/** Explicit configuration for tools and core consumers; no Vite runtime required. */
export interface I18nConfig<Locale extends string = string> {
  readonly locales: readonly Locale[];
  readonly sourceLocale: Locale;
  readonly include: readonly string[];
  readonly catalogsDir: string;
}

/** A locale's `{ id: message }` projection. Non-source catalogs carry English for untranslated ids. */
export type CatalogMessages = Readonly<Record<string, string>>;

/** Runtime view: locales plus one lazy loader per locale, so only the active catalog ships. */
export type I18nRuntimeConfig = Pick<I18nConfig, "locales" | "sourceLocale"> & {
  readonly loaders: Readonly<Record<string, () => Promise<CatalogMessages>>>;
};

export function defineI18nConfig<const Locales extends readonly string[]>(
  config: Omit<I18nConfig<Locales[number]>, "locales" | "sourceLocale"> & {
    readonly locales: Locales;
    readonly sourceLocale: NoInfer<Locales[number]>;
  },
) {
  return config;
}

export * from "./core/index";
