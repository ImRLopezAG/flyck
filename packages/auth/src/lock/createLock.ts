import type { AppState } from "flyck/kit";
import { biometricsBackend, type BiometricResult, type BiometricsBackend } from "../biometrics";
import type { AdapterCredentials } from "../vault";
import { toMilliseconds, type Duration } from "./duration";

export interface BiometricLockOptions {
  /** Whether the lock is on, such as a user setting. Read on start, sign-in and each return from the background. */
  enabled: () => boolean;
  /**
   * How long the app may stay in the background before it locks. At 0, every return locks.
   * @defaultValue 0
   */
  lockAfter?: Duration;
  /**
   * Accepts the device passcode, PIN or pattern too. A new enrollment then keeps the session.
   * @defaultValue false
   */
  allowDeviceCredential?: boolean;
  /**
   * A route that shows the lock screen, such as `/locked`. Locked navigations redirect to it
   * with the target in `?redirect=`. Without it, a built-in lock screen covers the app.
   */
  lockRoute?: string;
  /**
   * The text the biometric prompt shows.
   * @defaultValue "Unlock"
   */
  prompt?: string;
}

export type LockStatus = "unlocked" | "locked";

/** How an unlock attempt ended. `invalidated`: the enrollment changed and the session was ended. */
export type UnlockResult = BiometricResult | "invalidated";

export interface BiometricLock {
  readonly options: BiometricLockOptions;
  status(): LockStatus;
  /** Whether an unlock prompt is showing. */
  unlocking(): boolean;
  /** Shows the prompt; on a match the app unlocks. Concurrent calls share one prompt. */
  unlock(): Promise<UnlockResult>;
  /** Locks now, as a return after `lockAfter` would. Does nothing without a session or with the lock off. */
  lock(): void;
  /** Resolves once the app is unlocked. */
  whenUnlocked(): Promise<void>;
  /** Calls `listener` after each change of status or of `unlocking`. Returns a function that stops. */
  subscribe(listener: (status: LockStatus) => void): () => void;
  /** Applies a change of `enabled()`: protects the signed-in session, or drops the protection. */
  refresh(): Promise<void>;
  /**
   * The lock screen is showing, so the cover put up for the app switcher may go. With `cover`,
   * the built-in lock screen also shows natively above every sheet, modal and toast until the
   * unlock, since those sit above the app's own views.
   */
  presented(cover?: LockCoverOptions): void;
}

/** The native lock screen's text and colors. */
export interface LockCoverOptions {
  title: string;
  action: string;
  dark: boolean;
}

/** What `createAuth` and the router hand the lock; internal. */
export interface LockHost extends BiometricLock {
  /** The cold-start check, inside the splash. */
  start(): Promise<UnlockResult | undefined>;
  signedIn(): Promise<void>;
  signedOut(): Promise<void>;
  appState(state: AppState): void;
}

/**
 * The protected item an unlock reads when the adapter cannot protect its own credentials; bound
 * to the current enrollment, so a new face or finger invalidates it.
 */
export const UNLOCK_KEY = "flyck.unlock";

export interface LockDependencies {
  backend?: () => BiometricsBackend;
  now?: () => number;
  /** Ends the session after an enrollment change. */
  onInvalidated: () => Promise<void>;
  /** Whether there is a signed-in session. */
  hasSession: () => boolean;
  /** The adapter's credentials, which the unlock reads through the prompt. */
  credentials?: AdapterCredentials;
}

export function createBiometricLock(options: BiometricLockOptions, dependencies: LockDependencies): LockHost {
  const backend = dependencies.backend ?? biometricsBackend;
  const now = dependencies.now ?? Date.now;
  const lockAfter = toMilliseconds(options.lockAfter ?? 0);
  const allow = options.allowDeviceCredential === true;
  const prompt = options.prompt ?? "Unlock";
  let status: LockStatus = "unlocked";
  let pending: Promise<UnlockResult> | undefined;
  let backgroundAt: number | undefined;
  let shield = false;
  /** Whether the lock screen showed since the app locked. */
  let shown = false;
  let waiting: (() => void)[] = [];
  const listeners = new Set<(status: LockStatus) => void>();

  const notify = () => {
    for (const listener of Array.from(listeners)) listener(status);
  };
  const setShield = (on: boolean) => {
    if (shield === on) return;
    shield = on;
    try {
      backend().setPrivacyShield(on);
    } catch {
      if (process.env.NODE_ENV !== "production") console.warn("flyck: the privacy shield failed.");
    }
  };
  const release = () => {
    try {
      backend().releasePrivacyShield();
    } catch {
      // Without the native module there is no cover to remove.
    }
  };
  let covered = false;
  const showCover = (cover: LockCoverOptions) => {
    try {
      backend().showLockCover(cover.title, cover.action, cover.dark, () => void unlock());
      covered = true;
    } catch {
      if (process.env.NODE_ENV !== "production") console.warn("flyck: the lock cover failed.");
    }
  };
  const hideCover = () => {
    if (!covered) return;
    covered = false;
    try {
      backend().hideLockCover();
    } catch {
      // Without the native module there is no cover to remove.
    }
  };
  const setStatus = (next: LockStatus) => {
    if (status === next) return;
    status = next;
    shown = false;
    if (next === "unlocked") {
      hideCover();
      const resolved = waiting;
      waiting = [];
      for (const resolve of resolved) resolve();
    }
    notify();
  };
  const active = () => dependencies.hasSession() && options.enabled();
  const credentials = dependencies.credentials;
  // The session's own credentials go behind biometrics; without them, a marker item does.
  const protect = () =>
    credentials !== undefined
      ? credentials.protect({ allowDeviceCredential: allow })
      : backend().setProtected(UNLOCK_KEY, "1", allow);
  const unprotect = async () => {
    if (credentials !== undefined) await credentials.protect(null);
    else
      await backend()
        .deleteProtected(UNLOCK_KEY)
        .catch(() => {});
  };

  const attempt = async (): Promise<UnlockResult> => {
    const outcome =
      credentials !== undefined
        ? await credentials.unlock(prompt)
        : (await backend().getProtected(UNLOCK_KEY, prompt)).outcome;
    switch (outcome) {
      case "success":
        setStatus("unlocked");
        return "success";
      case "missing": {
        // The lock was turned on without a protected item yet: authenticate, then write it.
        const asked = await backend().authenticate(prompt, allow);
        if (asked === "unavailable" && unenrolled()) return invalidate();
        if (asked !== "success") return asked === "cancel" || asked === "lockout" ? asked : "unavailable";
        await protect();
        setStatus("unlocked");
        return "success";
      }
      case "invalidated":
        return invalidate();
      case "unavailable": {
        if (unenrolled()) return invalidate();
        return "unavailable";
      }
      default:
        return outcome;
    }
  };
  // Every face or finger was removed: the enrollment changed, as far as the session goes.
  const unenrolled = () => {
    const info = safeStatus();
    return !allow && info !== undefined && !info.enrolled;
  };
  const safeStatus = () => {
    try {
      return backend().status();
    } catch {
      return undefined;
    }
  };
  const invalidate = async (): Promise<UnlockResult> => {
    if (credentials !== undefined) await credentials.wipe().catch(() => {});
    else
      await backend()
        .deleteProtected(UNLOCK_KEY)
        .catch(() => {});
    await dependencies.onInvalidated();
    setShield(false);
    setStatus("unlocked");
    return "invalidated";
  };

  const unlock = (): Promise<UnlockResult> => {
    if (status === "unlocked") return Promise.resolve("success");
    if (pending !== undefined) return pending;
    const run = attempt().then(
      (result) => {
        pending = undefined;
        notify();
        return result;
      },
      () => {
        pending = undefined;
        notify();
        if (process.env.NODE_ENV !== "production") console.warn("flyck: the unlock failed.");
        return "unavailable" as const;
      },
    );
    pending = run;
    notify();
    return run;
  };

  const lock = () => {
    if (!active()) return;
    credentials?.lock();
    setShield(true);
    setStatus("locked");
  };

  return {
    options,
    status: () => status,
    unlocking: () => pending !== undefined,
    unlock,
    lock,
    whenUnlocked: () => (status === "unlocked" ? Promise.resolve() : new Promise((resolve) => waiting.push(resolve))),
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async refresh() {
      if (!dependencies.hasSession()) {
        if (!options.enabled()) credentials?.disableIfEmpty?.();
        return;
      }
      if (options.enabled()) {
        // The cover goes up first, so a failed write leaves the app covered.
        setShield(true);
        await protect();
      } else {
        await unprotect();
        setShield(false);
        setStatus("unlocked");
      }
    },
    presented(cover) {
      if (status !== "locked") return;
      // The native cover goes up before the app switcher's cover comes down.
      if (cover !== undefined && !covered) showCover(cover);
      shown = true;
      release();
    },
    async start() {
      if (!active()) return undefined;
      lock();
      return unlock();
    },
    async signedIn() {
      if (!options.enabled()) return;
      setShield(true);
      await protect();
    },
    async signedOut() {
      backgroundAt = undefined;
      setShield(false);
      setStatus("unlocked");
      // The adapter deleted its credentials when it signed out.
      if (credentials === undefined)
        await backend()
          .deleteProtected(UNLOCK_KEY)
          .catch(() => {});
    },
    appState(state) {
      if (state === "background") {
        backgroundAt ??= now();
        return;
      }
      if (state !== "active") return;
      const since = backgroundAt;
      backgroundAt = undefined;
      // A clock set back while in the background makes the elapsed time negative; that locks too.
      const elapsed = since === undefined ? undefined : now() - since;
      if (elapsed !== undefined && status === "unlocked" && (elapsed >= lockAfter || elapsed < 0)) lock();
      if (status === "locked") {
        // The cover stays until the lock screen shows. The prompt asks on a return from the
        // background, never on the active state its own dismissal brings.
        if (shown) release();
        if (since !== undefined) void unlock();
        return;
      }
      release();
    },
  };
}
