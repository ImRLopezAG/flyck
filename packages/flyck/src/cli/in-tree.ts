// Temporary registrations: each feature extraction moves its contributions into that package.
import { planTelemetry } from "./telemetry";
import { planActivity } from "./activity";
import { planNetwork } from "./network";
import { planShortcuts } from "./shortcuts";
import { planTasks } from "./tasks";
import { applyNotifications, doctorNotifications } from "./notifications";
import { planPermissions, readPermissionsEntry, doctorPermissions } from "./permissions";
import { planLocales } from "./locales";
import { planBiometrics } from "./biometrics";
import { planMaterial, doctorMaterial } from "./material";
import { planShare, doctorShare } from "./share";
import { planSplash, readSplashOptions } from "./splash";
import { runIcon, doctorIcon } from "./icon";
import { applySplash, type Output } from "../cli-kit/apply";
import { runSourcemaps } from "./sourcemaps";
import { runLinks } from "./links";
import { runI18n } from "./i18n";
import { linkingWithAuth } from "../plugin/auth";
import { readAuthEntry } from "./entries";
import type { DiscoveredModule, SetupStep } from "./discover";

const apply = (root: string, plan: { outputs: Output[]; notes?: string[] }) => ({
  written: applySplash(root, plan.outputs),
  notes: plan.notes ?? [],
});
const setup: SetupStep[] = [
  { name: "shortcuts", run: (root, options) => apply(root, planShortcuts(root, options.shortcuts ?? [])) },
  { name: "activity", run: (root, options) => apply(root, planActivity(root, options)) },
  { name: "network", run: (root) => apply(root, planNetwork(root)) },
  {
    name: "splash",
    run: (root, options) =>
      apply(root, { outputs: options.splash === undefined ? [] : planSplash(root, options.splash) }),
  },
  { name: "tasks", run: (root) => apply(root, planTasks(root)) },
  { name: "notifications", after: ["activity"], run: applyNotifications },
  {
    name: "permissions",
    after: ["notifications"],
    run: (root) => apply(root, planPermissions(root, readPermissionsEntry(root))),
  },
  { name: "share", run: (root) => apply(root, planShare(root)) },
  { name: "telemetry", run: (root) => apply(root, planTelemetry(root)) },
  { name: "locales", run: (root) => apply(root, planLocales(root)) },
  { name: "biometrics", after: ["locales"], run: (root, options) => apply(root, planBiometrics(root, options.auth)) },
  { name: "material", after: ["splash"], run: (root, options) => apply(root, planMaterial(root, options)) },
  { name: "icons", run: (root, options) => ({ written: runIcon(root, options.icon), notes: [] }) },
];

export const inTreeModules: readonly DiscoveredModule[] = [
  {
    name: "flyck:in-tree",
    module: {
      setup,
      linking: (root) => linkingWithAuth(undefined, readAuthEntry(root)),
      commands: [
        {
          name: "sourcemaps",
          description: "Upload composed Hermes maps and native debug symbols.",
          run: (_root, argv) => runSourcemaps(argv),
        },
        { name: "links", description: "Export association files or test links on native platforms.", run: runLinks },
        { name: "i18n", description: "Extract, check and translate message catalogs.", run: runI18n },
        {
          name: "splash",
          description: "Write the native launch layer from app.json.",
          run: (root) => {
            applySplash(root, planSplash(root, readSplashOptions(root)));
            return 0;
          },
        },
      ],
      doctor: [
        doctorNotifications,
        doctorPermissions,
        doctorShare,
        doctorMaterial,
        (root, options) => {
          const { problems, warnings } = doctorIcon(root, options.icon);
          for (const warning of warnings) console.log(`flyck doctor: warning: ${warning}`);
          return problems;
        },
      ],
    },
  },
];
