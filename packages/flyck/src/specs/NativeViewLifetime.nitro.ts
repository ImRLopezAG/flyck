import { Android, iOS, type HybridObject } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeViewLifetime";

export interface ViewProbe {
  alive: () => boolean;
}

/** Weak handle to a platform view. Created only for explicitly watched development refs. */
@Android({ language: "kotlin", implementation: { className: "HybridNativeViewLifetime" } })
@iOS({ language: "swift", implementation: { className: "HybridNativeViewLifetime" } })
export declare class NativeViewLifetime extends HybridObject {
  public constructor();
  probe(view: View): ViewProbe | undefined;
}
