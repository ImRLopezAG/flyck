import { readAppEntry } from "flyck/cli-kit";
import { parseActivity, ACTIVITY_ENTRY, type ActivityPluginOptions } from "../plugin/activity";
export type SetupOptions = ActivityPluginOptions & { multiWindow?: boolean };
export const readActivityEntry = (root: string) => parseActivity(readAppEntry(root, ACTIVITY_ENTRY));
