import { createRootRoute, Outlet } from "nitro-router";
import { localFlags } from "../flags";
import { loadPreferences, toastDefaults } from "../preferences";

export const Route = createRootRoute({
  // Saved choices apply before the first screen: colour scheme and language.
  beforeLoad: async () => {
    await loadPreferences();
  },
  flags: { adapter: localFlags },
  // A function, so every toast reads the saved position when it shows.
  toast: toastDefaults,
  component: Outlet,
});
