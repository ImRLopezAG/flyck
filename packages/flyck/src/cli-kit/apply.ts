import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { assertContained } from "./contained";
/** One native file `splash` writes: its text, or the source of a copied asset. */
export type Output = { path: string; text: string } | { path: string; copy: string };

/** Writes what changed and returns the paths it wrote; a second run writes nothing. */
export function applySplash(root: string, outputs: readonly Output[]): string[] {
  const written: string[] = [];
  for (const output of outputs) assertContained(root, output.path);
  for (const output of outputs) {
    const next = "text" in output ? Buffer.from(output.text) : readFileSync(output.copy);
    const current = existsSync(output.path) ? readFileSync(output.path) : undefined;
    if (current !== undefined && current.equals(next)) continue;
    mkdirSync(dirname(output.path), { recursive: true });
    if ("text" in output) writeFileSync(output.path, output.text);
    else copyFileSync(output.copy, output.path);
    written.push(output.path);
  }
  return written;
}
