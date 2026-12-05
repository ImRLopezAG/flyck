import { custom, defineFlags, type FlagSnapshot } from "nitro-router/flags";

// The app's flags: the experimental section stays hidden until a provider turns it on.
export default defineFlags({
  "experimental-section": false,
});

/** A local provider; a real app would ask its flag service here. */
export const localFlags = custom({
  name: "settings",
  fetch: async (): Promise<FlagSnapshot> => ({ "experimental-section": true }),
});
