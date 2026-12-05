import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/AuthNative";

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
  secureDelete(key: string): Promise<void>;
  /**
   * Opens `url` in the system's auth browser and resolves to the URL it was redirected to under
   * `callbackUrl`, or undefined when the user closed it. `ephemeral` asks iOS not to share
   * cookies with Safari.
   */
  openAuthSession(url: string, callbackUrl: string, ephemeral: boolean): Promise<string | undefined>;
}
