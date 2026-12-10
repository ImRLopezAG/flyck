import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/AuthNative";

/** The strongest biometric the device offers. */
export type BiometricKind = "faceId" | "touchId" | "fingerprint" | "face" | "iris" | "none";

export interface BiometricStatusInfo {
  /** The device has biometric hardware the app may use. */
  available: boolean;
  /** At least one face or finger is enrolled. */
  enrolled: boolean;
  kind: BiometricKind;
}

/**
 * How a biometric check ended. `invalidated` means the protected key no longer opens because
 * the enrolled faces or fingers changed; `missing` means there is no protected item.
 */
export type BiometricOutcome = "success" | "cancel" | "lockout" | "unavailable" | "invalidated" | "missing";

export interface ProtectedRead {
  outcome: BiometricOutcome;
  /** The value, when `outcome` is `success`. */
  value?: string;
}

/**
 * The native pieces every auth provider needs: a secure item store (the iOS Keychain; on Android,
 * values encrypted with an Android Keystore key) and a browser sign-in session
 * (`ASWebAuthenticationSession` on iOS, Custom Tabs on Android).
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridAuthNative" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridAuthNative" },
})
export declare class AuthNative extends HybridObject {
  public constructor();
  /** Isolated HTTP: no cookie jar, no cache and no redirects. Returns a JSON response envelope. */
  request(url: string, method: string, headers: string, body: string | undefined): Promise<string>;
  /** The stored value, or undefined when there is none or it can no longer be decrypted. */
  secureGet(key: string): Promise<string | undefined>;
  secureSet(key: string, value: string): Promise<void>;
  /** Deletes the key's plain and protected copies. */
  secureDelete(key: string): Promise<void>;
  /**
   * Deletes one copy of the key: the protected one when `protectedCopy`, else the plain one.
   * Lets a write land before the other copy is removed, so a crash never leaves neither.
   */
  secureDeleteCopy(key: string, protectedCopy: boolean): Promise<void>;
  /**
   * Opens `url` in the system's auth browser and resolves to the URL it was redirected to under
   * `callbackUrl`, or undefined when the user closed it. Android ignores `ephemeral` (Custom Tabs
   * have no private session). `ephemeral` asks iOS not to share
   * cookies with Safari.
   */
  openAuthSession(url: string, callbackUrl: string, ephemeral: boolean): Promise<string | undefined>;
  /** The device's biometric hardware and enrollment. */
  biometricStatus(): BiometricStatusInfo;
  /** Shows Face ID, Touch ID or BiometricPrompt, falling back to the passcode when allowed. */
  authenticate(prompt: string, allowDeviceCredential: boolean): Promise<BiometricOutcome>;
  /**
   * Stores `value` behind biometrics: a Keychain item bound to the current enrollment, or a
   * Keystore key that needs user authentication and is invalidated by a new enrollment.
   */
  secureSetProtected(key: string, value: string, allowDeviceCredential: boolean): Promise<void>;
  /** Reads a protected item, showing the biometric prompt with `prompt`. */
  secureGetProtected(key: string, prompt: string): Promise<ProtectedRead>;
  /**
   * While on, the window is covered before the system snapshots it for the app switcher (iOS)
   * or marked secure (Android, which also blocks screenshots).
   */
  setPrivacyShield(enabled: boolean): void;
  /** Removes the iOS cover put up when the app left the foreground. The app calls it once it shows no protected content. */
  releasePrivacyShield(): void;
  /**
   * Shows an opaque lock screen above every window, sheet, dialog and toast of the app, with
   * `title` and an `action` button that calls `onUnlock`. It stays until `hideLockCover`.
   * `dark` picks the colors.
   */
  showLockCover(title: string, action: string, dark: boolean, onUnlock: () => void): void;
  hideLockCover(): void;
}
