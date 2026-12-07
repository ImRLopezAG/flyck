import type { Register } from "./register";

/**
 * What the `{ t }` argument of tab, screen and `screenOptions` functions is without i18n: it
 * returns the message as written, and `t.id` returns the id.
 */
export type SourceTranslator = ((message: string, values?: Record<string, unknown>) => string) & {
  id(id: string, values?: Record<string, unknown>): string;
  readonly locale: string;
  setLocale(locale: string): Promise<void>;
};

/** The `{ t }` argument's type: the i18n package's translator when the app registers it, else the passthrough. */
export type Translator = Register extends { translator: infer T } ? T : SourceTranslator;
