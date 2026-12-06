import { defineTask } from "nitro-router/tasks";
import { syncInBackground } from "../sync";

// The background pull: the OS wakes the app now and then, and a sync brings in what other installs
// changed and sends what this one changed while offline. It does nothing while sync is off.
export const Task = defineTask({
  schedule: { every: "15m", network: "any" },
  async run({ signal }) {
    await syncInBackground(signal);
  },
});
