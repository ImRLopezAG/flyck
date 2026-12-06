import { useSyncExternalStore } from "react";
import { createSync, syncDatabase, useSyncStatus } from "nitro-router/db";
import { useNetwork } from "nitro-router/state";
import database from "./database";
import { syncLine, type SyncLine } from "./logic";
import { loadSettings, readSettings, useSettings } from "./settings";

type Controller = ReturnType<typeof createSync>;
let controller: Controller | undefined;
let busy = false;
const busyListeners = new Set<() => void>();
const setBusy = (next: boolean) => {
  busy = next;
  busyListeners.forEach((notify) => notify());
};

/**
 * Starts or stops scheduled sync to match the setting. Off, the app never calls the sync server:
 * no controller exists and nothing asks the database to push or pull. On, it pushes shortly after
 * a change, and pulls when the network returns and every minute while the app is open.
 */
export async function applySyncSetting(): Promise<void> {
  const { syncEnabled } = await loadSettings();
  if (!syncEnabled) {
    controller?.dispose();
    controller = undefined;
    return;
  }
  if (controller !== undefined) return;
  const db = await database;
  controller = createSync({
    db: db.$client,
    push: { debounce: 500 },
    pull: { onReconnect: true, every: 60_000 },
  });
}

/** Pushes, then pulls, now. Resolves quietly when sync is off. Failures show in the status line. */
export async function syncNow(options: { signal?: AbortSignal } = {}): Promise<void> {
  const { syncEnabled } = await loadSettings();
  if (!syncEnabled) return;
  const db = await database;
  setBusy(true);
  try {
    await syncDatabase(db.$client, options);
  } finally {
    setBusy(false);
  }
}

/**
 * What a background task or a silent push runs: one sync, if the user turned sync on. It needs no
 * screen, so it opens the database and settings by itself.
 */
export async function syncInBackground(signal?: AbortSignal): Promise<boolean> {
  if (!(await loadSettings()).syncEnabled) return false;
  await syncNow(signal === undefined ? {} : { signal });
  return true;
}

export function useSyncBusy(): boolean {
  return useSyncExternalStore(
    (listener) => {
      busyListeners.add(listener);
      return () => void busyListeners.delete(listener);
    },
    () => busy,
    () => busy,
  );
}

/** The quiet line under the notes list, from the sync setting, the network and the sync status. */
export function useSyncLine(): SyncLine {
  const settings = useSettings();
  const network = useNetwork();
  const status = useSyncStatus();
  return syncLine({
    enabled: settings.syncEnabled,
    online: network.isConnected,
    pending: status.pending,
    failed: status.failed,
    pushing: status.pushing === true,
    pulling: status.pulling === true,
  });
}

export { readSettings };
