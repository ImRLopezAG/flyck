import { createRootRoute, Outlet } from "nitro-router";
import { useAppStateEffect } from "nitro-router/state";
import { loadNotes } from "../notes";
import { loadSettings } from "../settings";
import { applySyncSetting, syncNow } from "../sync";

/** Pulls when the app returns to the foreground, while sync is on. */
function SyncHost() {
  useAppStateEffect((state, previous) => {
    if (state === "active" && previous !== "active") void syncNow().catch(() => {});
  });
  return null;
}

export const Route = createRootRoute({
  // The database is migrated before this runs. Notes and settings load from disk, so every screen
  // opens with no network; scheduled sync starts only when the user turned it on.
  beforeLoad: async () => {
    await Promise.all([loadNotes(), loadSettings()]);
    await applySyncSetting();
  },
  component: function Root() {
    return (
      <>
        <SyncHost />
        <Outlet />
      </>
    );
  },
});
