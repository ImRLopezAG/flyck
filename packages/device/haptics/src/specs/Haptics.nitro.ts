import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/Haptics";

/** How hard an impact feels. */
export type HapticImpactStyle = "light" | "medium" | "heavy" | "soft" | "rigid";

/** The outcome a notification haptic signals. */
export type HapticNotifyType = "success" | "warning" | "error";

/**
 * System haptics: `UIImpactFeedbackGenerator`, `UINotificationFeedbackGenerator` and
 * `UISelectionFeedbackGenerator` on iOS, and `View.performHapticFeedback` on Android, which honours
 * the system's touch feedback setting and needs no permission.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridHaptics" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridHaptics" },
})
export declare class Haptics extends HybridObject {
  public constructor();
  /** On Android 8.1 to 13, `light` and `selection` are the same tick. */
  impact(style: HapticImpactStyle): void;
  /** Android has no warning pattern, so `warning` plays a short tick there. */
  notify(type: HapticNotifyType): void;
  selection(): void;
}
