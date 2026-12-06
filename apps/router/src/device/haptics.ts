import { loadDevice, type DeviceModule } from "./native";

/** How hard an impact feels. */
export type HapticImpactStyle = "light" | "medium" | "heavy" | "soft" | "rigid";

/** The outcome a notification haptic signals. */
export type HapticNotifyType = "success" | "warning" | "error";

interface NativeHaptics {
  impact(style: HapticImpactStyle): void;
  notify(type: HapticNotifyType): void;
  selection(): void;
}

const module: DeviceModule = { pkg: "@nitro-router/device-haptics", name: "haptics.Haptics" };

/**
 * System haptics. Needs `@nitro-router/device-haptics`. The system skips a haptic when the user
 * turned touch feedback off, so a call is always safe.
 */
export const haptics = {
  /** A tap of the given weight, for a button press or a collision. Defaults to `medium`. */
  impact(style: HapticImpactStyle = "medium"): void {
    loadDevice<NativeHaptics>(module).impact(style);
  },
  /**
   * A success, warning or error pattern, for the result of an action. Defaults to `success`.
   * Android has no warning pattern, so `warning` plays a short tick there.
   */
  notify(type: HapticNotifyType = "success"): void {
    loadDevice<NativeHaptics>(module).notify(type);
  },
  /**
   * A light tick for a selection changing, such as a picker wheel or a segmented control. On
   * Android 8.1 to 13 it feels the same as a `light` impact.
   */
  selection(): void {
    loadDevice<NativeHaptics>(module).selection();
  },
};
