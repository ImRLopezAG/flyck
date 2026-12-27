import type { BiometricOutcome } from "./specs/AuthNative.nitro";
import { biometricsBackend } from "./biometrics";
import { secureStore, writeSecureItem } from "./native";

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
  /**
   * Deletes every credential, protected or not, and opens the vault empty, even when a delete fails,
   * so a sign-in can follow. Only a failed sign-out that found the vault locked leaves it locked.
   */
  wipe(): Promise<void>;
  /** Drop protection only after the last credential was successfully removed. */
  disableIfEmpty?(): boolean;
  /** Wipe locked credentials immediately, then finish signing out after earlier mutations. */
  signOutAfter?(previous: Promise<void>, pendingLogin: boolean): Promise<void>;
}

/** Decides whether the credentials an unlock read belong to the session the app shows. */
export interface CredentialOwner {
  /** Whether a missing protected item leaves a summary without credentials. */
  missing?(): Promise<boolean>;
  matches(values: ReadonlyMap<string, string>): Promise<boolean>;
  /**
   * Runs after credentials that do not match were deleted and the vault was opened empty, so a
   * waiting sign-in may read the empty vault before this settles.
   */
  forget(): Promise<void>;
}

/**
 * Secure items an adapter keeps its credentials in. Without protection each key is an ordinary
 * `secureStore` item. Behind biometrics all keys sit in one protected item, read with one prompt
 * on unlock and held in memory until the app locks again; until then reads and writes wait.
 */
export interface CredentialVault extends AdapterCredentials {
  /** Whether reads and writes currently use the protected item. */
  protected(): boolean;
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string, written?: () => void): Promise<void>;
  /** Deletes one credential. When the delete fails, the credential stays readable, so it can be tried again. */
  delete(key: string): Promise<void>;
  /** With `owner`, credentials that do not match are deleted instead of opened: `invalidated`. */
  unlock(prompt: string, owner?: CredentialOwner): Promise<BiometricOutcome>;
  /** Runs `fn` once unlocked, and keeps the credentials in memory until it settles, even if the app locks meanwhile. */
  hold<T>(fn: () => Promise<T>): Promise<T>;
  /** Resolves once the credentials can be read; at once when none are stored, since there is nothing to unlock. */
  whenUnlocked(): Promise<void>;
  /**
   * Runs a sign-out, without waiting for an unlock. A lock asked for before it ends is deferred, so
   * the sign-out never waits for an unlock either; it applies if `fn` fails and is dropped otherwise.
   */
  signingOut<T>(fn: () => Promise<T>): Promise<T>;
}

/**
 * A vault named `name` for the given `keys`. The protected item is stored under `name`, so no
 * key's unprotected copy is ever read once the vault is behind biometrics.
 */
export function createCredentialVault(
  name: string,
  keys: readonly string[],
  shared?: {
    key: string;
    clearPlain: () => Promise<void>;
    move: (run: () => Promise<void>) => Promise<void>;
  },
): CredentialVault {
  let protection: CredentialProtection = null;
  /** The unlocked credentials, while behind biometrics. */
  let cache: Map<string, string> | undefined;
  /** The last unlock found nothing protected, so the unprotected items are the ones to move. */
  let missing = false;
  /** Nothing is stored, so a locked vault can open without a prompt. */
  let empty = false;
  /** The stored items may hold something `cache` does not, so a delete must reach them. */
  let dirty = false;
  /** Sign-outs and cleanups that are deleting every credential, or waiting to. */
  let purging = 0;
  let busy = 0;
  let lockWhenIdle = false;
  let waiting: (() => void)[] = [];
  let writes: Promise<unknown> = Promise.resolve();
  /**
   * An unlock read that started before the last bump is stale. `persist` bumps it once the item was
   * written, `purge` before and after its deletes, and wipe, configure and protect as they start.
   */
  let generation = 0;
  /** Mutations of the stored items and of `protection` run one at a time. */
  let exclusive: Promise<unknown> = Promise.resolve();
  const serially = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = exclusive.then(fn, fn);
    exclusive = next.catch(() => {});
    return next;
  };
  /** Runs `fn` alone, once unlocked; waits for the unlock again when the vault locked meanwhile. */
  const whileUnlocked = async <T>(fn: () => Promise<T>): Promise<T> => {
    for (;;) {
      await whenUnlocked();
      const result = await serially(async () => (isLocked() ? undefined : { value: await fn() }));
      if (result) return result.value;
    }
  };

  const isLocked = () => protection !== null && cache === undefined;
  const releaseWaiting = () => {
    const resolved = waiting;
    waiting = [];
    for (const resolve of resolved) resolve();
  };
  const open = (values: Map<string, string>) => {
    cache = values;
    missing = false;
    releaseWaiting();
  };
  const whenUnlocked = () => {
    if (isLocked() && empty) open(new Map());
    return isLocked() ? new Promise<void>((resolve) => waiting.push(resolve)) : Promise.resolve();
  };
  const endHold = () => {
    busy -= 1;
    if (busy === 0 && lockWhenIdle) {
      lockWhenIdle = false;
      if (protection !== null) cache = undefined;
    }
  };
  const readPlain = async () => {
    const values = new Map<string, string>();
    for (const key of keys) {
      const value = await secureStore.get(key);
      if (value !== undefined) values.set(key, value);
    }
    return values;
  };
  const deletePlain = async () => {
    for (const key of keys) {
      if (shared?.key === key) await shared.clearPlain();
      else await secureStore.delete(key);
    }
  };
  const persist = (values: ReadonlyMap<string, string>, written?: () => void) => {
    const settings = protection;
    const leftovers = dirty;
    // Before the first await: a lock asked for during the write must not find an empty vault.
    empty = false;
    dirty = true;
    const next = writes
      .then(async () => {
        if (settings === null) return;
        if (values.size === 0) await secureStore.delete(name);
        else
          await writeSecureItem(
            name,
            JSON.stringify(Object.fromEntries(values)),
            {
              requireBiometric: true,
              allowDeviceCredential: settings.allowDeviceCredential,
            },
            written,
          );
        if (leftovers) await deletePlain();
        dirty = false;
        empty = values.size === 0;
        // What waits for an unlock has nothing left to wait for.
        if (empty && isLocked()) releaseWaiting();
      })
      .finally(() => {
        // A read started before the item was written would bring the previous values back.
        generation += 1;
      });
    writes = next.catch(() => {});
    return next;
  };
  /**
   * Runs `fn`, which deletes every credential, inside the mutex. What was read before the deletes, or
   * during them while the item was still there, never opens the vault.
   */
  const purge = async (fn: () => Promise<void>): Promise<void> => {
    generation += 1;
    purging += 1;
    try {
      await fn();
    } finally {
      generation += 1;
      purging -= 1;
    }
  };

  const vault: CredentialVault = {
    configure(next) {
      generation += 1;
      protection = next;
      cache = undefined;
      empty = false;
      if (next === null) releaseWaiting();
    },
    protected: () => protection !== null,
    disableIfEmpty() {
      if (!empty || protection === null || busy > 0) return false;
      vault.configure(null);
      return true;
    },
    locked: isLocked,
    whenUnlocked,
    async get(key) {
      while (isLocked()) await whenUnlocked();
      // Read after the wait, which also ends when the protection is removed.
      return protection === null ? secureStore.get(key) : cache?.get(key);
    },
    set(key, value, written) {
      return whileUnlocked(async () => {
        if (protection === null) return writeSecureItem(key, value, undefined, written);
        const before = cache!;
        const values = new Map(before);
        values.set(key, value);
        await persist(values, () => {
          if (cache === before) cache = values;
          written?.();
        });
      });
    },
    delete(key) {
      return whileUnlocked(async () => {
        if (protection === null) return secureStore.delete(key);
        const before = cache!;
        const values = new Map(before);
        if (!values.delete(key) && !dirty) return;
        await persist(values);
        // Dropped from memory only now, so a failed delete does not look like an ended session.
        if (cache === before) cache = values;
      });
    },
    wipe() {
      // From the call on, not only once the mutex is free: a read that ends meanwhile is stale too.
      generation += 1;
      purging += 1;
      const wiped = async () => {
        // An open vault is emptied first, so nothing refreshes or saves what is being deleted. A
        // locked one opens only at the end: until then, what waits for the unlock keeps waiting.
        if (cache !== undefined) cache = new Map();
        dirty = true;
        try {
          await writes;
          await secureStore.delete(name);
          await deletePlain();
          dirty = false;
          empty = true;
          if (protection !== null) open(new Map());
        } catch (error) {
          // A sign-out from the lock screen asked to stay locked if it fails; a sign-in may follow any other wipe.
          if (isLocked() && !lockWhenIdle) open(new Map());
          throw error;
        } finally {
          purging -= 1;
        }
      };
      return serially(() => purge(wiped));
    },
    async signingOut(fn) {
      busy += 1;
      try {
        const result = await fn();
        // Nothing is left to lock.
        lockWhenIdle = false;
        return result;
      } finally {
        endHold();
      }
    },
    async hold(fn) {
      while (isLocked()) await whenUnlocked();
      busy += 1;
      try {
        return await fn();
      } finally {
        endHold();
      }
    },
    async unlock(prompt, owner) {
      for (;;) {
        if (protection === null) return "success";
        const started = generation;
        const read = await biometricsBackend().getProtected(name, prompt);
        // Written, deleted, wiped, reconfigured or moved while the prompt showed: what was read is
        // stale. A passed prompt still unlocks a vault that is open, such as under a hold; a locked
        // one is read again, unless its credentials are gone or going.
        const stale = (): BiometricOutcome | "again" => {
          if (read.outcome !== "success") return "cancel";
          if (isLocked()) return empty || purging > 0 ? "cancel" : "again";
          lockWhenIdle = false;
          return "success";
        };
        // Only the prompt runs outside the mutex; opening the vault and its cleanup are one mutation.
        const outcome =
          generation !== started
            ? stale()
            : await serially(async () => {
                if (generation !== started) return stale();
                switch (read.outcome) {
                  case "success": {
                    let values = new Map<string, string>();
                    try {
                      values = new Map(Object.entries(JSON.parse(read.value ?? "{}") as Record<string, string>));
                    } catch {
                      // An unreadable item holds no credentials.
                    }
                    // Only what comes from storage is checked: an open vault holds the current session.
                    if (cache === undefined && owner !== undefined) {
                      const matches = await owner.matches(values);
                      if (generation !== started) return stale();
                      if (!matches) {
                        await purge(async () => {
                          await secureStore.delete(name);
                          await deletePlain();
                          dirty = false;
                          empty = true;
                          open(new Map());
                          lockWhenIdle = false;
                          // The credentials are gone, so a sign-in can follow even if this fails.
                          await owner.forget();
                        });
                        return "invalidated";
                      }
                    }
                    if (cache === undefined) dirty = values.size === 0;
                    // A vault still open, such as under a sign-out, may have changed since the read.
                    open(cache ?? values);
                    // A lock requested while an earlier hold ran is superseded by this unlock.
                    lockWhenIdle = false;
                    // An unprotected copy left by an interrupted move must never outlive the protected one.
                    await deletePlain();
                    return "success";
                  }
                  case "invalidated":
                    // The credentials are gone; so is any older unprotected copy.
                    await purge(async () => {
                      await deletePlain();
                      dirty = true;
                      open(new Map());
                      lockWhenIdle = false;
                    });
                    return "invalidated";
                  case "missing": {
                    const orphaned = await owner?.missing?.();
                    if (generation !== started) return stale();
                    if (orphaned) return "invalidated";
                    missing = true;
                    return "missing";
                  }
                  default:
                    return read.outcome;
                }
              });
        if (outcome !== "again") return outcome;
      }
    },
    lock() {
      if (protection === null) return;
      if (busy > 0) lockWhenIdle = true;
      else cache = undefined;
    },
    async protect(next) {
      const apply = async () => {
        if (next === null) {
          if (protection === null) return;
          return whileUnlocked(async () => {
            if (protection === null) return;
            const values = cache!;
            await writes;
            for (const [key, value] of values) await secureStore.set(key, value);
            await secureStore.delete(name);
            generation += 1;
            protection = null;
            cache = undefined;
            lockWhenIdle = false;
            // The app may have locked during the move; nothing is left to unlock.
            releaseWaiting();
          });
        }
        // The unprotected copies are the ones to move; otherwise the unlocked ones are.
        const plain = () => protection === null || (cache === undefined && missing);
        for (;;) {
          if (!plain()) await whenUnlocked();
          const done = await serially(async () => {
            let values: Map<string, string>;
            if (plain()) values = await readPlain();
            // Locked again while waiting for the mutex: wait for the next unlock.
            else if (cache === undefined) return false;
            else values = cache;
            generation += 1;
            protection = next;
            // An unlock that found nothing protected ends with this first write; any other change
            // of the setting leaves a deferred lock in place.
            if (missing) lockWhenIdle = false;
            open(values);
            await persist(values);
            await deletePlain();
            return true;
          });
          if (done) return;
        }
      };
      if (!shared) return apply();
      if (next === null && protection !== null) return vault.hold(() => shared.move(apply));
      if (next !== null && (protection === null || missing)) return shared.move(apply);
      return apply();
    },
  };
  return vault;
}
