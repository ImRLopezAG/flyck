import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/HostingProbe";

/**
 * Which toolkit draws the probe's button: `hosted` is SwiftUI on iOS and Compose on Android,
 * `classic` is UIKit on iOS and a Material View on Android.
 */
export type HostingToolkit = "hosted" | "classic";

/** Time spent by every probe since the last reset, in milliseconds. */
export interface HostingTimings {
  created: number;
  creationMs: number;
  measured: number;
  measureMs: number;
}

/**
 * A button drawn by one toolkit inside a Nitro view whose size Yoga takes from the button. It
 * measures what hosting a SwiftUI or Compose control costs against a UIKit or Material View one.
 */
@iOS({ language: "swift", implementation: { className: "HybridHostingProbe" } })
@Android({ language: "kotlin", implementation: { className: "HybridHostingProbe" } })
export declare class HostingProbe extends View {
  public constructor();
  /** Set once, right after creation; the probe builds its control then. */
  toolkit: HostingToolkit;
  title: string;
  /** Totals across all probes. */
  readTimings(): HostingTimings;
  resetTimings(): void;
}
