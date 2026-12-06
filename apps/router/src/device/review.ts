import { loadDevice, type DeviceModule } from "./native";

interface NativeReview {
  request(): Promise<void>;
}

const module: DeviceModule = { pkg: "@nitro-router/device-review", name: "review.Review" };

/**
 * The system review prompt. Needs `@nitro-router/device-review`: `AppStore.requestReview` on iOS
 * and Play In-App Review on Android.
 */
export const review = {
  /**
   * Asks the system to show its review prompt. It resolves when the request is handed over; neither
   * system says whether a prompt appeared, and both limit how often one can. Debug builds on iOS
   * always show it, and an Android build not installed from Play usually does not.
   */
  async request(): Promise<void> {
    await loadDevice<NativeReview>(module).request();
  },
};
