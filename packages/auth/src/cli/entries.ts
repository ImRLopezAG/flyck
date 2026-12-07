import { readAppEntry } from "flyck/cli-kit";
import { AUTH_ENTRY, parseAuth } from "../plugin/auth";
export function readAuthEntry(root: string) {
  const entry = readAppEntry(root, AUTH_ENTRY);
  return entry === undefined ? undefined : parseAuth(entry);
}
