import { applySplash, type SetupStep } from "flyck/cli-kit";
import { knownOwnedBlocks, type CliModule } from "flyck/cli-kit";
import { planTasks } from "./tasks";

// `@flyck/tasks`'s CLI contributions, which flyck finds through this package's `flyck` field.

/** The app delegate that runs tasks on iOS, each task's identifier, and WorkManager's service. */
export const setup: readonly SetupStep[] = [
  {
    name: "tasks",
    run: (root) => {
      const plan = planTasks(root);
      return { written: applySplash(root, plan.outputs), notes: plan.notes };
    },
  },
];

/** The manifest blocks and Info.plist entries setup writes for this package. */
export const generated: CliModule["generated"] = (root) => knownOwnedBlocks(root)["@flyck/tasks"] ?? [];

/** The `flyck add tasks` declaration: registers the bundler plugin in app.json. */
export const defaultPlugin: CliModule["defaultPlugin"] = "@flyck/tasks/plugin";
