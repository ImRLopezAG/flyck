import { applySplash, type CliModule, type SetupStep } from "flyck/cli-kit";
import { doctorShare, planShare } from "./share";

// `@flyck/share`'s CLI contributions, which flyck finds through this package's `flyck` field.

/** The Android file provider sharing files needs, and the folders it may serve. */
export const setup: readonly SetupStep[] = [
  { name: "share", run: (root) => ({ written: applySplash(root, planShare(root).outputs), notes: [] }) },
];

export const doctor: CliModule["doctor"] = [doctorShare];
