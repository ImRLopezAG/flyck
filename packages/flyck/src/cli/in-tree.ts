// Temporary registrations: each feature extraction moves its contributions into that package.
import { planNetwork } from "./network";
import { planMaterial, doctorMaterial } from "./material";
import { planSplash, readSplashOptions } from "./splash";
import { runIcon, doctorIcon } from "./icon";
import { applySplash, type Output } from "../cli-kit/apply";
import { runLinks } from "./links";
import type { DiscoveredModule, SetupStep } from "./discover";

const apply = (root: string, plan: { outputs: Output[]; notes?: string[] }) => ({
  written: applySplash(root, plan.outputs),
  notes: plan.notes ?? [],
});
const setup: SetupStep[] = [
  { name: "network", run: (root) => apply(root, planNetwork(root)) },
  {
    name: "splash",
    run: (root, options) =>
      apply(root, { outputs: options.splash === undefined ? [] : planSplash(root, options.splash) }),
  },
  { name: "material", after: ["splash"], run: (root, options) => apply(root, planMaterial(root, options)) },
  { name: "icons", run: (root, options) => ({ written: runIcon(root, options.icon), notes: [] }) },
];

export const inTreeModules: readonly DiscoveredModule[] = [
  {
    name: "flyck:in-tree",
    module: {
      setup,
      commands: [
        { name: "links", description: "Export association files or test links on native platforms.", run: runLinks },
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
