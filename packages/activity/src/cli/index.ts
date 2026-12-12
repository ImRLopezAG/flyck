import { applySplash, type CliGenerator, type SetupStep } from "flyck/cli-kit";
import { planWidget } from "./widget";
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
export const generators: readonly CliGenerator[] = [
  {
    name: "widget",
    argument: "<name>",
    description: "Create a home-screen widget: a WidgetKit extension on iOS and a Glance widget on Android.",
    run: (root, name) => {
      const plan = planWidget(root, name);
      return { written: applySplash(root, plan.outputs), notes: plan.notes };
    },
  },
];
