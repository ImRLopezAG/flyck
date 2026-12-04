import type { StandardSchemaV1 } from "@standard-schema/spec";

export interface EnvSpec<Public extends Record<string, StandardSchemaV1>> {
  public: Public;
}

export type Env<Public extends Record<string, StandardSchemaV1>> = {
  readonly [Name in keyof Public]: StandardSchemaV1.InferOutput<Public[Name]>;
};

/**
 * Declares the app's public env variables with Standard Schema validators.
 * The `nitro-router/plugin/env` bundler plugin replaces this call with the validated values at build time.
 */
export function defineEnv<Public extends Record<string, StandardSchemaV1>>(spec: EnvSpec<Public>): Env<Public> {
  void spec;
  throw new Error('defineEnv needs the "nitro-router/plugin/env" entry in app.json bundler.plugins.');
}
