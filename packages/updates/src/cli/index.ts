import { join, relative, sep } from "node:path";
import { applySplash, iosAppFolder, type CliModule } from "flyck/cli-kit";
import { runUpdate } from "./publish";
import { doctorUpdates, END, MANIFEST, PLIST_KEYS, planUpdates, START } from "./setup";

// `@flyck/updates`'s CLI contributions, which flyck finds through this package's `flyck` field.

export const defaultPlugin: CliModule["defaultPlugin"] = "@flyck/updates/plugin";

export const setup: CliModule["setup"] = [
  { name: "updates", run: (root) => ({ written: applySplash(root, planUpdates(root).outputs), notes: [] }) },
];

export const doctor: CliModule["doctor"] = [doctorUpdates];

export const commands: CliModule["commands"] = [
  {
    name: "update",
    description: "Over-the-air updates: keygen, and publish a signed static manifest and bundle.",
    run: runUpdate,
  },
];

export const generated: CliModule["generated"] = (root) => {
  let plist: string | undefined;
  try {
    plist = relative(root, join(iosAppFolder(root), "Info.plist"))
      .split(sep)
      .join("/");
  } catch {}
  return [
    { kind: "block", file: MANIFEST, start: START, end: END },
    ...(plist === undefined ? [] : PLIST_KEYS.map((key) => ({ kind: "plist-key" as const, file: plist!, key }))),
  ];
};
