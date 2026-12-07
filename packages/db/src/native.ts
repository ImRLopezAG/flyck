import { Database } from "#turso/database";
import * as turso from "#turso/io";
import { createHybrid } from "./hybrid";
import type { TursoInstaller } from "./specs/TursoInstaller.nitro";

export { Database };

/** The HTTP transport Turso's sync IO calls for each request. */
export type TursoHttpImpl = (
  url: string,
  request: { method: string; headers: Record<string, string>; body?: ArrayBuffer },
) => Promise<{ status: number; arrayBuffer(): Promise<ArrayBuffer> }>;

/**
 * Turso's sync HTTP hook, when the installed SDK has one. Stock
 * `@tursodatabase/sync-react-native` 0.8.4 lacks it, so it is read from the module namespace
 * rather than imported by name, which would fail to link against the stock SDK.
 */
const hook: unknown = "setHttpImpl" in turso ? Reflect.get(turso, "setHttpImpl") : undefined;
export const setHttpImpl: ((implementation: TursoHttpImpl) => void) | undefined =
  typeof hook === "function" ? (hook as (implementation: TursoHttpImpl) => void) : undefined;

/** Installs Turso into this runtime, without loading React Native's entry point. */
export function installTurso(): void {
  createHybrid<TursoInstaller>("TursoInstaller").install(0);
  turso.setFileSystemImpl(
    async (path) => {
      const data = __TursoProxy.fsReadFile(path);
      return data === null ? new Uint8Array(0) : new Uint8Array(data);
    },
    async (path, data) => {
      // Respect typed-array offsets; Turso's filesystem writes the whole ArrayBuffer.
      __TursoProxy.fsWriteFile(path, data.slice().buffer as ArrayBuffer);
    },
  );
}
