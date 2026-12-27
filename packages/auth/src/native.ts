import type { AuthNative } from "./specs/AuthNative.nitro";
import { ensureCrypto } from "flyck/kit";
import { loadHybrid } from "./hybrid";
import { BiometricError, biometricsBackend } from "./biometrics";
import { awaitCallback, isUnderCallback } from "./callbacks";
import { sha256 } from "@noble/hashes/sha2.js";

let module: AuthNative | undefined;

function native(): AuthNative {
  module ??= loadHybrid<AuthNative>("AuthNative");
  if (module === undefined) {
    throw new Error("@flyck/auth needs its native module. Run nitro-ui prepare.");
  }
  return module;
}

/** The unprotected secure item calls, which `mockBiometrics` replaces in tests. */
export interface SecureItemsBackend {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

let itemsOverride: SecureItemsBackend | undefined;

/** Replaces the unprotected secure items, or restores the native ones with undefined. For tests. */
export function setSecureItemsBackend(backend: SecureItemsBackend | undefined) {
  itemsOverride = backend;
}

function items(): SecureItemsBackend {
  if (itemsOverride !== undefined) return itemsOverride;
  const module = native();
  return {
    get: (key) => module.secureGet(key),
    set: (key, value) => module.secureSet(key, value),
    delete: (key) => module.secureDeleteCopy(key, false),
  };
}

async function removeBoth(key: string): Promise<void> {
  await items().delete(key);
  await biometricsBackend().deleteProtected(key);
}

/** Options for one secure item. */
export interface SecureStoreOptions {
  /**
   * Stores the value behind biometrics: on iOS a Keychain item bound to the enrolled faces or
   * fingers, on Android a Keystore key that needs the user's authentication. A change of
   * enrollment makes the value unreadable, and `get` then resolves to undefined.
   */
  requireBiometric?: boolean;
  /** With `requireBiometric`, the device passcode also opens the value, and a new enrollment keeps it. */
  allowDeviceCredential?: boolean;
}

export interface SecureGetOptions {
  /**
   * Reads a value stored with `requireBiometric`, showing Face ID or BiometricPrompt with this
   * text. A cancelled or locked-out prompt rejects with a `BiometricError`.
   */
  prompt?: string;
}

/** Internal vault writes need to know if a failure followed a successful replacement. */
export async function writeSecureItem(
  key: string,
  value: string,
  options?: SecureStoreOptions,
  written?: () => void,
): Promise<void> {
  if (options?.requireBiometric === true) {
    await biometricsBackend().setProtected(key, value, options.allowDeviceCredential === true);
    written?.();
    await items().delete(key);
    return;
  }
  await items().set(key, value);
  written?.();
  await biometricsBackend().deleteProtected(key);
}

/**
 * Small secrets such as session and refresh tokens: the iOS Keychain (readable after the first
 * unlock, never synced or backed up to another device), and on Android values encrypted with a
 * Keystore key. Session tokens belong here, never in plain app storage.
 */
export const secureStore = {
  async get(key: string, options?: SecureGetOptions): Promise<string | undefined> {
    if (options?.prompt === undefined) return items().get(key);
    const read = await biometricsBackend().getProtected(key, options.prompt);
    switch (read.outcome) {
      case "success":
        return read.value;
      // A new enrollment invalidated the key; the value is gone, as if signed out.
      case "invalidated":
      case "missing":
        return undefined;
      default:
        throw new BiometricError(read.outcome);
    }
  },
  /**
   * Stores `value`. A key holds one copy: storing it with a different protection deletes the
   * other copy once the write succeeded, so a key moved behind biometrics never stays readable
   * without them, and a crash mid-write never loses the value (such as a rotated refresh token).
   */
  set(key: string, value: string, options?: SecureStoreOptions): Promise<void> {
    return writeSecureItem(key, value, options);
  },
  /** Deletes the key, protected or not. */
  delete(key: string): Promise<void> {
    return removeBoth(key);
  },
};

export interface AuthSessionOptions {
  /**
   * The redirect URL the provider returns to, such as `myapp://auth/callback`. The redirect is
   * handed to the sign-in and never routes as a screen.
   */
  callback: string;
  /** iOS: do not share cookies with Safari, so the user signs in afresh. Ignored on Android. */
  ephemeral?: boolean;
}

/**
 * Opens `url` in the system's auth browser (`ASWebAuthenticationSession`, Android Custom Tabs)
 * and resolves to the URL it redirected to under `callback`, or `'cancel'` when the user closed it.
 */
export async function openAuthSession(url: string, options: AuthSessionOptions): Promise<string> {
  const { callback } = options;
  let resolveRouted!: (url: string) => void;
  const routed = new Promise<string>((resolve) => (resolveRouted = resolve));
  // Android may deliver the redirect to the activity, which forwards it to the router.
  const stop = awaitCallback(callback, resolveRouted);
  try {
    const result = await Promise.race([native().openAuthSession(url, callback, options.ephemeral === true), routed]);
    if (result === undefined) return "cancel";
    if (!isUnderCallback(result, callback))
      throw new Error("openAuthSession: the redirect is not under the callback URL.");
    return result;
  } finally {
    stop();
  }
}

const base64url = (bytes: Uint8Array) => {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const chars = Math.min(4, Math.ceil(((bytes.length - i) * 8) / 6));
    for (let j = 0; j < chars; j++) out += alphabet[(n >> (18 - j * 6)) & 63];
  }
  return out;
};

/** The RFC 7636 S256 challenge of a PKCE `verifier`. */
export function pkceChallenge(verifier: string): string {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) throw new Error("pkceChallenge: not an RFC 7636 verifier.");
  return base64url(sha256(Uint8Array.from(verifier, (char) => char.charCodeAt(0))));
}

/** A fresh PKCE pair: a 43-character verifier from 32 secure random bytes and its S256 challenge. */
export function pkce(): { verifier: string; challenge: string; method: "S256" } {
  ensureCrypto();
  const crypto = (globalThis as { crypto?: { getRandomValues?: (array: Uint8Array) => Uint8Array } }).crypto;
  if (crypto?.getRandomValues === undefined) throw new Error("pkce: no secure random source is available.");
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  return { verifier, challenge: pkceChallenge(verifier), method: "S256" };
}

/** Internal auth transport, isolated from shared HTTP cookies and caches. */
export const authRequest = async (url: string, method: string, headers: string, body?: string) => {
  const verb = method.toUpperCase();
  if (verb === "GET" || verb === "HEAD") {
    // Fetch clients pass an empty body on GET and HEAD, which Android's HTTP client refuses.
    if (body !== undefined && body !== "") throw new Error(`@flyck/auth: a ${verb} request cannot have a body.`);
    return native().request(url, method, headers, undefined);
  }
  return native().request(url, method, headers, body);
};
