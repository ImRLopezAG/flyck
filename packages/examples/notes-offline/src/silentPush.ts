import { onSilentPush } from "nitro-router/notifications";
import { syncInBackground } from "./sync";

// A silent push with `{ "notes": "sync" }` asks the app to sync, so an edit made on another install
// shows up without opening the app. It does nothing while sync is off. It runs where the bundle
// evaluates, so a push that starts the app in the background finds it.
onSilentPush(async ({ data, signal }) => {
  if (data.notes !== "sync") return;
  await syncInBackground(signal);
});
