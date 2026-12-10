import type { Register } from "flyck";

/** What an adapter reports for one flag: on or off, or the variant an experiment assigned. */
export type FlagValue = boolean | string;

/** Every flag the provider reported, by name. A flag the provider omits has its default. */
export type FlagSnapshot = Readonly<Record<string, FlagValue>>;

/** What an adapter's `fetch` is told about the user the flags are for. */
export interface FlagFetchContext {
  /** The signed-in user's id from `createAuth`, or undefined when signed out or without auth. */
  userId: string | undefined;
}

/** A flag provider. `posthog`, `growthbook` and `custom` build one; any other can implement this. */
export interface FlagsAdapter {
  /** Names the provider in exposure events. */
  name: string;
  /** Resolves with every flag for the user. A rejection keeps the cached values. */
  fetch(context: FlagFetchContext): Promise<FlagSnapshot>;
}

/** The root route's `flags` option. */
export interface FlagsOptions {
  adapter: FlagsAdapter;
  /** Where values are kept for the next cold start. Only `'mmkv'` exists. */
  cache?: "mmkv";
  /** When values are fetched again, beyond the fetch at start. Defaults to `'onForeground'`. */
  refresh?: "onForeground";
}

/**
 * A `src/flags.ts` declaration: each flag's name and what it can be. `false` or `true` declares
 * an on/off flag with that default. A list of variants declares an experiment; until the provider
 * assigns a variant, `useExperiment` returns undefined and a `variant` route shows its `component`.
 */
export type FlagDeclaration = Readonly<Record<string, boolean | readonly [string, ...string[]]>>;

/** The declaration the app registered through `src/flags.ts`, or undefined when it has none. */
type Declared = Register extends { flags: infer TFlags } ? TFlags : undefined;

type KeysWhere<TFlags, TValue> = {
  [K in keyof TFlags & string]: TFlags[K] extends TValue ? K : never;
}[keyof TFlags & string];

/** The name of any declared flag; any string until the app has a `src/flags.ts`. */
export type FlagName = [Declared] extends [undefined] ? string : Extract<keyof Declared, string>;

/** The name of a declared on/off flag. */
export type BooleanFlagName = [Declared] extends [undefined] ? string : KeysWhere<Declared, boolean>;

/** The name of a declared experiment. */
export type ExperimentName = [Declared] extends [undefined]
  ? string
  : KeysWhere<Declared, readonly [string, ...string[]]>;

/** The variants of a declared experiment, or `string` when the app has no declaration. */
export type VariantOf<TName extends string> = [Declared] extends [undefined]
  ? string
  : TName extends keyof Declared
    ? Declared[TName] extends readonly string[]
      ? Declared[TName][number]
      : never
    : never;
