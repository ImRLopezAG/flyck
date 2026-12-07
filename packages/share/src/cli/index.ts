import { applySplash, type CliModule, type SetupStep } from "flyck/cli-kit";
import { knownOwnedBlocks } from "flyck/cli-kit";
import { doctorShare, planShare } from "./share";

// `@flyck/share`'s CLI contributions, which flyck finds through this package's `flyck` field.

/** The Android file provider sharing files needs, and the folders it may serve. */
export const setup: readonly SetupStep[] = [
  { name: "share", run: (root) => ({ written: applySplash(root, planShare(root).outputs), notes: [] }) },
];

export const doctor: CliModule["doctor"] = [doctorShare];

/** The manifest blocks and Info.plist entries setup writes for this package. */
export const generated: CliModule["generated"] = (root) => knownOwnedBlocks(root)["@flyck/share"] ?? [];
