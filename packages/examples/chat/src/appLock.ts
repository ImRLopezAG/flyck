/** What the app lock change needs, so it can run without the native modules. */
export interface AppLockPorts {
  /** The lock setting the runtime reads. */
  state: { enabled: boolean };
  /** Persists the setting where a cold start sees it. */
  persist: (enabled: boolean) => Promise<unknown>;
  /** Makes the runtime (privacy shield and lock) follow the setting. */
  refresh: () => Promise<unknown>;
}

/**
 * Thrown when a change failed and the rollback did not finish. `enabled` is the setting the
 * runtime was last told to follow, which may differ from what is stored or what native protection
 * is doing, so the UI shows it instead of assuming the previous setting.
 */
export class AppLockRollbackError extends Error {
  constructor(
    readonly enabled: boolean,
    readonly causes: readonly unknown[],
  ) {
    super(
      `The app lock could not be changed, and the previous setting could not be fully restored. It may be ${
        enabled ? "on" : "off"
      } until you open Settings again.`,
    );
    this.name = "AppLockRollbackError";
  }
}

/**
 * Turns the app lock on or off. If that fails, such as without an enrolled biometric, it puts the
 * previous setting back: the persisted value and the runtime are restored independently, so a
 * failed write does not stop the runtime from dropping the privacy shield. When either restore
 * fails it throws an `AppLockRollbackError`.
 */
export async function changeAppLock(enabled: boolean, ports: AppLockPorts) {
  const previous = ports.state.enabled;
  ports.state.enabled = enabled;
  try {
    await ports.persist(enabled);
    await ports.refresh();
  } catch (error) {
    ports.state.enabled = previous;
    const failures: unknown[] = [];
    await ports.persist(previous).catch((reason: unknown) => void failures.push(reason));
    await ports.refresh().catch((reason: unknown) => void failures.push(reason));
    if (failures.length > 0) throw new AppLockRollbackError(previous, [error, ...failures]);
    throw error;
  }
}
