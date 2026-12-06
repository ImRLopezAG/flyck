// telemetry-adapters — begin
import { planTelemetry } from "./telemetry";
// telemetry-adapters — end
import type { SetupOptions } from "./entries";
import { planActivity } from "./activity";
import { planLinking } from "./linking";
import { linkingWithAuth } from "../plugin/auth"; // followups
// links — begin
import { planShare } from "./share";
// links — end
// offline — begin
import { planNetwork } from "./network";
// offline — end
import { planShortcuts } from "./shortcuts";
import { applySplash, planSplash } from "./splash";
// tasks — begin
import { planTasks } from "./tasks";
// tasks — end
// notifications — begin
import { applyNotifications } from "./notifications";
// notifications — end
// permissions — begin
import { planPermissions, readPermissionsEntry } from "./permissions";
// permissions — end
// i18n — begin
import { planLocales } from "./locales";
// i18n — end
// biometric — begin
import { planBiometrics } from "./biometrics";
// biometric — end
// paths — begin
import { planTsconfig } from "./conventions";
// paths — end
// material-colours — begin
import { planMaterial } from "./material";
// material-colours — end
import { planSimulatorArchs } from "./simulator-archs";
// app-icons — begin
import { runIcon } from "./icon";
// app-icons — end
// subscribers — begin
import { planSubscribers } from "./subscribers";
// subscribers — end

/**
 * Writes flyck's native settings from the plugin options, one part after another so each
 * part reads what the one before wrote. Returns the files written and what is left to do by hand.
 */
export function runSetup(root: string, options: SetupOptions) {
  const linking = planLinking(root, linkingWithAuth(options.linking, options.auth)); // followups
  const written = applySplash(root, linking.outputs);
  const shortcuts = planShortcuts(root, options.shortcuts ?? []);
  written.push(...applySplash(root, shortcuts.outputs));
  const activity = planActivity(root, options);
  written.push(...applySplash(root, activity.outputs));
  // offline — begin
  written.push(...applySplash(root, planNetwork(root).outputs));
  // offline — end
  if (options.splash !== undefined) written.push(...applySplash(root, planSplash(root, options.splash)));
  const notes = [...linking.notes, ...shortcuts.notes, ...activity.notes];
  // tasks — begin
  const tasks = planTasks(root);
  written.push(...applySplash(root, tasks.outputs));
  notes.push(...tasks.notes);
  // tasks — end
  // notifications — begin
  // After the activity part, so it sees whether Live Updates already ask for POST_NOTIFICATIONS.
  const notifications = applyNotifications(root);
  written.push(...notifications.written);
  notes.push(...notifications.notes);
  // notifications — end
  // permissions — begin
  // After the notifications part, so POST_NOTIFICATIONS is declared once, by whichever owns it.
  const permissionSetup = planPermissions(root, readPermissionsEntry(root));
  written.push(...applySplash(root, permissionSetup.outputs));
  notes.push(...permissionSetup.notes);
  // permissions — end
  // links — begin
  written.push(...applySplash(root, planShare(root).outputs));
  // links — end
  // telemetry-adapters — begin
  const telemetry = planTelemetry(root);
  written.push(...applySplash(root, telemetry.outputs));
  notes.push(...telemetry.notes);
  // telemetry-adapters — end
  // i18n — begin
  written.push(...applySplash(root, planLocales(root).outputs));
  // i18n — end
  // biometric — begin
  // After the locales part, which rewrites Info.plist too.
  const biometricSetup = planBiometrics(root, options.auth);
  written.push(...applySplash(root, biometricSetup.outputs));
  notes.push(...biometricSetup.notes);
  // biometric — end
  // paths — begin
  const tsconfig = planTsconfig(root, options);
  if (tsconfig !== undefined) written.push(...applySplash(root, [tsconfig]));
  // paths — end
  // material-colours — begin
  // After the splash part, which names the app theme the splash hands over to.
  const material = planMaterial(root, options);
  written.push(...applySplash(root, material.outputs));
  notes.push(...material.notes);
  // material-colours — end
  written.push(...applySplash(root, planSimulatorArchs(root).outputs));
  // subscribers — begin
  // The native lifecycle subscribers the installed packages declare in flyck-module.json.
  written.push(...applySplash(root, planSubscribers(root).outputs));
  // subscribers — end
  // app-icons — begin
  // Last, so it edits the manifest and project after every other part.
  written.push(...runIcon(root, options.icon));
  // app-icons — end
  return { written: [...new Set(written)], notes };
}
