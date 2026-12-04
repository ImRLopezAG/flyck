import { Database } from "#turso/database";
import { setFileSystemImpl } from "#turso/io";
import { TursoInstaller } from "./specs/TursoInstaller.nitro";

export { Database };
export { setHttpImpl } from "#turso/io";
export type { DatabaseOpts, BindParams, Row, SQLiteValue } from "@tursodatabase/sync-react-native/lib/typescript/types";

/** Installs Turso into this runtime, without loading React Native's entry point. */
export function installTurso(): void {
  new TursoInstaller().install(0);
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
