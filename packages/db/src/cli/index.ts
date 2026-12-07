import { applySplash, type CliModule } from "flyck/cli-kit";
import { planSimulatorArchs } from "./simulator-archs";
export const setup: NonNullable<CliModule["setup"]> = [
  {
    name: "db:simulator-archs",
    run(root) {
      return { written: applySplash(root, planSimulatorArchs(root).outputs), notes: [] };
    },
  },
];

export const defaultPlugin = "@flyck/db/plugin";
