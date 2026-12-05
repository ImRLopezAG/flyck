import type { AuthNative, BiometricKind, BiometricOutcome, ProtectedRead } from "../specs/AuthNative.nitro";
import { loadHybrid } from "../native/hybrid";

/** The strongest biometric the device offers. */
export type BiometricType = BiometricKind;

export interface BiometricStatus {
  /** The device has biometric hardware the app may use. */
  available: boolean;
  /** At least one face or finger is enrolled. */
  enrolled: boolean;
  type: BiometricType;
}

/** How `biometrics.authenticate` ended. */
export type BiometricResult = "success" | "cancel" | "lockout" | "unavailable";

export interface AuthenticateOptions {
  /** Why the app asks, shown in the prompt (BiometricPrompt's title; Touch ID's subtitle). */
  prompt: string;
  /** Accepts the device passcode, PIN or pattern when biometrics fail or are unavailable. */
  allowDeviceCredential?: boolean;
}

/** The native biometric calls, which `nitro-router/testing` replaces. */
export interface BiometricsBackend {
  status(): BiometricStatus;
  authenticate(prompt: string, allowDeviceCredential: boolean): Promise<BiometricOutcome>;
  setProtected(key: string, value: string, allowDeviceCredential: boolean): Promise<void>;
  getProtected(key: string, prompt: string): Promise<ProtectedRead>;
  deleteProtected(key: string): Promise<void>;
  setPrivacyShield(enabled: boolean): void;
  releasePrivacyShield(): void;
  showLockCover(title: string, action: string, dark: boolean, onUnlock: () => void): void;
  hideLockCover(): void;
}

let native: AuthNative | undefined;
let override: BiometricsBackend | undefined;

function nativeBackend(): BiometricsBackend {
  native ??= loadHybrid<AuthNative>("AuthNative");
  const module = native;
  if (module === undefined) {
    throw new Error("nitro-router/auth needs nitro-router's native module. Run nitro-ui prepare.");
  }
  return {
    status: () => {
      const info = module.biometricStatus();
      return { available: info.available, enrolled: info.enrolled, type: info.kind };
    },
    authenticate: (prompt, allow) => module.authenticate(prompt, allow),
    setProtected: (key, value, allow) => module.secureSetProtected(key, value, allow),
    getProtected: (key, prompt) => module.secureGetProtected(key, prompt),
    // One delete removes the plain and the protected item.
    deleteProtected: (key) => module.secureDelete(key),
    setPrivacyShield: (enabled) => module.setPrivacyShield(enabled),
    releasePrivacyShield: () => module.releasePrivacyShield(),
    showLockCover: (title, action, dark, onUnlock) => module.showLockCover(title, action, dark, onUnlock),
    hideLockCover: () => module.hideLockCover(),
  };
}

/** The backend in use: the test double when one is set, otherwise the native module. */
export function biometricsBackend(): BiometricsBackend {
  return override ?? nativeBackend();
}

/** Replaces the native biometric calls, or restores them with undefined. For tests. */
export function setBiometricsBackend(backend: BiometricsBackend | undefined) {
  override = backend;
}

const asResult = (outcome: BiometricOutcome): BiometricResult =>
  outcome === "success" || outcome === "cancel" || outcome === "lockout" ? outcome : "unavailable";

/** Face ID, Touch ID and BiometricPrompt. */
export const biometrics = {
  /** Whether the device has biometric hardware, whether a face or finger is enrolled, and which kind. */
  async status(): Promise<BiometricStatus> {
    return biometricsBackend().status();
  },
  /**
   * Shows the system biometric prompt. Resolves to `'success'`, `'cancel'` (dismissed or not
   * matched), `'lockout'` (too many failures) or `'unavailable'` (no hardware or nothing enrolled).
   */
  async authenticate(options: AuthenticateOptions): Promise<BiometricResult> {
    return asResult(await biometricsBackend().authenticate(options.prompt, options.allowDeviceCredential === true));
  },
};

/** A protected item could not be read because the user did not pass the prompt. */
export class BiometricError extends Error {
  readonly result: Exclude<BiometricResult, "success">;
  constructor(result: Exclude<BiometricResult, "success">) {
    super(`nitro-router: biometric check ended with "${result}".`);
    this.name = "BiometricError";
    this.result = result;
  }
}
