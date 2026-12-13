import { Android, iOS, type HybridObject } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/ViewLifetime";

export interface ViewProbe {
  alive: () => boolean;
}

/** Weak handle to a platform view. Created only for explicitly watched development refs. */
@Android({ language: "kotlin", implementation: { className: "HybridViewLifetime" } })
@iOS({ language: "swift", implementation: { className: "HybridViewLifetime" } })
export declare class ViewLifetime extends HybridObject {
  public constructor();
  probe(view: View): ViewProbe | undefined;
}
