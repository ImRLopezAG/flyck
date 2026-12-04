import { Android, Apple, type CustomType, type HybridObject } from "nitro-core";
export * from "#nitro/TursoInstaller";

/** The converter supplies the calling runtime; JavaScript passes zero. */
type RuntimeHandle = CustomType<number, "RuntimeHandle", { include: "RuntimeHandle.hpp" }>;

@Apple({
  language: "c++",
  implementation: { className: "HybridTursoInstaller", include: '"HybridTursoInstaller.hpp"' },
})
@Android({
  language: "c++",
  implementation: { className: "HybridTursoInstaller", include: '"HybridTursoInstaller.hpp"' },
})
export declare class TursoInstaller extends HybridObject {
  public constructor();
  install(runtime: RuntimeHandle): void;
}
