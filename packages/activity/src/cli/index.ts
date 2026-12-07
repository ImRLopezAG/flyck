import { applySplash, type SetupStep } from "flyck/cli-kit";
import { planActivity } from "./activity";
import { planShortcuts } from "./shortcuts";
import { readActivityEntry } from "./entries";
export const setup: readonly SetupStep[] = [
  {
    name: "shortcuts",
    run: (root) => ({
      written: applySplash(root, planShortcuts(root, readActivityEntry(root).shortcuts ?? []).outputs),
      notes: [],
    }),
  },
  {
    name: "activity",
    after: ["shortcuts"],
    run: (root, options) => {
      const plan = planActivity(root, { ...readActivityEntry(root), multiWindow: options.multiWindow });
      return { written: applySplash(root, plan.outputs), notes: plan.notes };
    },
  },
];
export const defaultPlugin = "@flyck/activity/plugin";
