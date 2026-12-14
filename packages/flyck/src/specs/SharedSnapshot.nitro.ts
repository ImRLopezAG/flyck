import { Android, iOS, type HybridObject } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/SharedSnapshot";

@Android({ language: "kotlin", implementation: { className: "HybridSharedSnapshot" } })
@iOS({ language: "swift", implementation: { className: "HybridSharedSnapshot" } })
export declare class SharedSnapshot extends HybridObject {
  public constructor();
  setSensitive(view: View, sensitive: boolean): void;
  capture(source: View): boolean;
  play(destination: View, duration: number): void;
  cancel(): void;
}
