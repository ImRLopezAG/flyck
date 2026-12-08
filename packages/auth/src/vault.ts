import type { BiometricOutcome } from "./specs/AuthNative.nitro";
import { biometricsBackend } from "./biometrics";
import { secureStore } from "./native";

/** How credentials are stored: without biometrics (null) or behind them. */
export type CredentialProtection = { allowDeviceCredential: boolean } | null;

/**
 * What an adapter that keeps its credentials in a `CredentialVault` exposes, so the biometric
 * lock can put them behind Face ID, Touch ID or BiometricPrompt.
 */
export interface AdapterCredentials {
  /** Sets how later writes are stored, without moving anything. Called once, before the first read. */
  configure(protection: CredentialProtection): void;
  /**
   * Moves the stored credentials behind biometrics, or out from behind them, and deletes the
   * old copy. While locked behind biometrics it waits for the unlock.
   */
  protect(protection: CredentialProtection): Promise<void>;
  /**
   * Reads the protected credentials through the prompt. `missing`: nothing is protected yet;
   * `invalidated`: a new enrollment made them unreadable, and they are gone.
   */
  unlock(prompt: string): Promise<BiometricOutcome>;
  /** Forgets the credentials read by `unlock`: reads and writes wait for the next unlock. */
  lock(): void;
  /** Whether the credentials are behind biometrics and not unlocked. */
  locked(): boolean;
  /** Deletes every credential, protected or not, and opens the vault empty. */
  wipe(): Promise<void>;
}

/**
 * Secure items an adapter keeps its credentials in. Without protection each key is an ordinary
 * `secureStore` item. Behind biometrics all keys sit in one protected item, read with one prompt
 * on unlock and held in memory until the app locks again; until then reads and writes wait.
 */
export interface CredentialVault extends AdapterCredentials {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  /** Runs `fn` once unlocked, and keeps the credentials in memory until it settles, even if the app locks meanwhile. */
  hold<T>(fn: () => Promise<T>): Promise<T>;
  /** Resolves once the credentials can be read. */
  whenUnlocked(): Promise<void>;
}

/**
 * A vault named `name` for the given `keys`. The protected item is stored under `name`, so no
 * key's unprotected copy is ever read once the vault is behind biometrics.
 */
export function createCredentialVault(name: string, keys: readonly string[]): CredentialVault {
  let protection: CredentialProtection = null;
  /** The unlocked credentials, while behind biometrics. */
  let cache: Map<string, string> | undefined;
  /** The last unlock found nothing protected, so the unprotected items are the ones to move. */
  let missing = false;
  let busy = 0;
  let lockWhenIdle = false;
  let waiting: (() => void)[] = [];
  let writes: Promise<unknown> = Promise.resolve();

  const isLocked = () => protection !== null && cache === undefined;
  const open = (values: Map<string, string>) => {
    cache = values;
    missing = false;
    // A lock requested while an earlier hold ran is superseded by this unlock.
    lockWhenIdle = false;
    const resolved = waiting;
    waiting = [];
    for (const resolve of resolved) resolve();
  };
  const whenUnlocked = () => (isLocked() ? new Promise<void>((resolve) => waiting.push(resolve)) : Promise.resolve());
  const readPlain = async () => {
    const values = new Map<string, string>();
    for (const key of keys) {
      const value = await secureStore.get(key);
      if (value !== undefined) values.set(key, value);
    }
    return values;
  };
  const deletePlain = async () => {
    for (const key of keys) await secureStore.delete(key);
  };
  const persist = () => {
    const values = cache;
    const settings = protection;
    const next = writes.then(async () => {
      if (values === undefined || settings === null) return;
      if (values.size === 0) await secureStore.delete(name);
      else
        await secureStore.set(name, JSON.stringify(Object.fromEntries(values)), {
          requireBiometric: true,
          allowDeviceCredential: settings.allowDeviceCredential,
        });
    });
    writes = next.catch(() => {});
    return next;
  };

  const vault: CredentialVault = {
    configure(next) {
      protection = next;
      cache = undefined;
    },
    locked: isLocked,
    whenUnlocked,
    async get(key) {
      if (protection === null) return secureStore.get(key);
      await whenUnlocked();
      return cache?.get(key);
    },
    async set(key, value) {
      if (protection === null) return secureStore.set(key, value);
      await whenUnlocked();
      cache!.set(key, value);
      await persist();
    },
    async delete(key) {
      if (protection === null) return secureStore.delete(key);
      await whenUnlocked();
      if (!cache!.delete(key)) return;
      await persist();
    },
    async wipe() {
      await writes;
      await secureStore.delete(name);
      await deletePlain();
      if (protection === null) cache = undefined;
      else open(new Map());
    },
    async hold(fn) {
      await whenUnlocked();
      busy += 1;
      try {
        return await fn();
      } finally {
        busy -= 1;
        if (busy === 0 && lockWhenIdle) {
          lockWhenIdle = false;
          if (protection !== null) cache = undefined;
        }
      }
    },
    async unlock(prompt) {
      if (protection === null) return "success";
      const read = await biometricsBackend().getProtected(name, prompt);
      switch (read.outcome) {
        case "success": {
          let values = new Map<string, string>();
          try {
            values = new Map(Object.entries(JSON.parse(read.value ?? "{}") as Record<string, string>));
          } catch {
            // An unreadable item holds no credentials.
          }
          open(values);
          // An unprotected copy left by an interrupted move must never outlive the protected one.
          await deletePlain();
          return "success";
        }
        case "invalidated":
          // The credentials are gone; so is any older unprotected copy.
          await deletePlain();
          open(new Map());
          return "invalidated";
        case "missing":
          missing = true;
          return "missing";
        default:
          return read.outcome;
      }
    },
    lock() {
      if (protection === null) return;
      if (busy > 0) lockWhenIdle = true;
      else cache = undefined;
    },
    async protect(next) {
      if (next === null) {
        if (protection === null) return;
        await whenUnlocked();
        const values = cache!;
        await writes;
        for (const [key, value] of values) await secureStore.set(key, value);
        await secureStore.delete(name);
        protection = null;
        cache = undefined;
        return;
      }
      let values: Map<string, string>;
      if (protection === null || (cache === undefined && missing)) values = await readPlain();
      else {
        await whenUnlocked();
        values = cache!;
      }
      protection = next;
      open(values);
      await persist();
      await deletePlain();
    },
  };
  return vault;
}
