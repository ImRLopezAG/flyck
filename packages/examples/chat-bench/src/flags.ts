import { custom, defineFlags, type FlagSnapshot } from "@flyck/flags";
import { getPreferences } from "./app/preferences";

// The app's flags. The provider is local: it answers with the overrides set in Settings ›
// Developer › Feature flags, and every other flag keeps its default here.
export default defineFlags({
  /** You › Subscriptions and the Premium sheet. */
  premium: true,
  /** The sticker button inside the composer's field. */
  stickers: true,
  /** How tall the chat list's rows are: an experiment with two variants. */
  "chat-list-density": ["comfortable", "compact"],
});

/** A local provider; a real app would ask its flag service (PostHog, GrowthBook) here. */
export const localFlags = custom({
  name: "local",
  fetch: async (): Promise<FlagSnapshot> => ({
    // Everyone is assigned the first variant unless an override picks another.
    "chat-list-density": "comfortable",
    ...getPreferences().flagOverrides,
  }),
});
