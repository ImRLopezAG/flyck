import { custom, defineFlags, type FlagSnapshot } from "nitro-router/flags";

// The lab's flags. `myapp://flags-lab` shows them.
export default defineFlags({
  "new-editor": false,
  "checkout-button": ["control", "green"],
});

/**
 * A local provider whose answer depends on the signed-in user, so switching users shows the
 * new user's flags: user a gets the new editor and the control button, user b the opposite.
 */
export const labFlags = custom({
  name: "lab",
  fetch: async ({ userId }): Promise<FlagSnapshot> => {
    if (userId === "a") return { "new-editor": true, "checkout-button": "control" };
    if (userId === "b") return { "new-editor": false, "checkout-button": "green" };
    return {};
  },
});
