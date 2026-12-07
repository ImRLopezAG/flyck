import { Database } from "#turso/database";
import { setFileSystemImpl } from "#turso/io";
import { createHybrid } from "./hybrid";
import type { TursoInstaller } from "./specs/TursoInstaller.nitro";

export { Database };
export { setHttpImpl } from "#turso/io";

/** Installs Turso into this runtime, without loading React Native's entry point. */
export function installTurso(): void {
  createHybrid<TursoInstaller>("TursoInstaller").install(0);
  setFileSystemImpl(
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
