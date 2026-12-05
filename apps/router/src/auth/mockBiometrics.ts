import type { BiometricOutcome } from "../specs/AuthNative.nitro";
import { setSecureItemsBackend } from "./native";
import { setBiometricsBackend, type BiometricResult, type BiometricStatus } from "./biometrics";

export interface MockBiometricsOptions {
  /** What `biometrics.status()` reports. Defaults to available, enrolled Face ID. */
  status?: Partial<BiometricStatus>;
  /** The result of every prompt that `next` did not script. Defaults to `'success'`. */
  result?: BiometricResult;
}

export interface MockBiometrics {
  /** Scripts the results of the next prompts, in order. */
  next(...results: BiometricResult[]): void;
  /** Changes the default result. */
  respond(result: BiometricResult): void;
  /** How many prompts showed, and with which text. */
  readonly prompts: readonly string[];
  /** A new face or finger was enrolled: protected items no longer open. */
  changeEnrollment(): void;
  /** Whether the app switcher cover is on, and how often it was released. */
  readonly shield: { readonly enabled: boolean; readonly releases: number };
  /** The native lock screen above every sheet and toast, while it shows. */
  readonly cover: { readonly title: string; readonly action: string; readonly unlock: () => void } | undefined;
  /** The protected items, as stored. */
  readonly items: ReadonlyMap<string, string>;
  /** The `secureStore` items stored without biometrics. */
  readonly secureItems: ReadonlyMap<string, string>;
  /** Restores the native module. */
  restore(): void;
}

/**
 * Replaces Face ID, Touch ID and BiometricPrompt with scripted results, for Node and harness
 * tests: `biometrics.authenticate`, every `secureStore` item, with or without `requireBiometric`,
 * and the biometric lock all go through it.
 *
 * On device, the real prompts are driven from the iOS Simulator's Features › Face ID menu
 * (Enrolled, then Matching Face or Non-matching Face) and from the Android emulator's Extended
 * Controls › Fingerprint (enroll a finger in Settings › Security first, then Touch Sensor).
 */
export function mockBiometrics(options: MockBiometricsOptions = {}): MockBiometrics {
  let fallback: BiometricResult = options.result ?? "success";
  const queue: BiometricResult[] = [];
  const prompts: string[] = [];
  const items = new Map<string, string>();
  const secureItems = new Map<string, string>();
  const invalidated = new Set<string>();
  const shield = { enabled: false, releases: 0 };
  let cover: MockBiometrics["cover"];
  const status: BiometricStatus = { available: true, enrolled: true, type: "faceId", ...options.status };
  const ask = (prompt: string): BiometricOutcome => {
    prompts.push(prompt);
    if (!status.available || !status.enrolled) return "unavailable";
    return queue.shift() ?? fallback;
  };
  setBiometricsBackend({
    status: () => ({ ...status }),
    authenticate: async (prompt) => ask(prompt),
    setProtected: async (key, value) => {
      invalidated.delete(key);
      items.set(key, value);
    },
    getProtected: async (key, prompt) => {
      if (invalidated.has(key)) return { outcome: "invalidated" };
      if (!items.has(key)) return { outcome: "missing" };
      const outcome = ask(prompt);
      return outcome === "success" ? { outcome, value: items.get(key) } : { outcome };
    },
    deleteProtected: async (key) => {
      items.delete(key);
      invalidated.delete(key);
    },
    setPrivacyShield: (enabled) => {
      shield.enabled = enabled;
    },
    releasePrivacyShield: () => {
      shield.releases += 1;
    },
    showLockCover: (title, action, _dark, onUnlock) => {
      cover = { title, action, unlock: onUnlock };
    },
    hideLockCover: () => {
      cover = undefined;
    },
  });
  setSecureItemsBackend({
    get: async (key) => secureItems.get(key),
    set: async (key, value) => void secureItems.set(key, value),
    delete: async (key) => void secureItems.delete(key),
  });
  return {
    next: (...results) => void queue.push(...results),
    respond: (result) => void (fallback = result),
    prompts,
    changeEnrollment() {
      for (const key of items.keys()) invalidated.add(key);
      items.clear();
    },
    shield,
    get cover() {
      return cover;
    },
    items,
    secureItems,
    restore: () => {
      setBiometricsBackend(undefined);
      setSecureItemsBackend(undefined);
    },
  };
}
