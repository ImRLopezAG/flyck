import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const SETTING = '"EXCLUDED_ARCHS[sdk=iphonesimulator*]" = x86_64;';

/** True when any source file under `src` imports nitro-router/db. */
export function usesDatabase(root: string): boolean {
  const walk = (dir: string): boolean =>
    readdirSync(dir).some((name) => {
      if (name === "node_modules" || name.startsWith(".")) return false;
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return walk(path);
      return /\.[cm]?[jt]sx?$/.test(name) && /["']nitro-router\/db["']/.test(readFileSync(path, "utf8"));
    });
  const src = join(root, "src");
  return existsSync(src) && walk(src);
}

/**
 * Adds the simulator x86_64 exclusion to every target build configuration (the blocks that name
 * PRODUCT_NAME). Turso ships no x86_64 simulator slice, so a generic simulator build cannot link.
 */
export function withSimulatorArchs(pbxproj: string): string {
  return pbxproj.replace(/buildSettings = \{\n([\s\S]*?)\n(\t*)\};/g, (block, body: string, indent: string) => {
    if (!body.includes("PRODUCT_NAME") || body.includes("EXCLUDED_ARCHS[sdk=iphonesimulator*]")) return block;
    return block.replace(/\n(\t*)PRODUCT_NAME = /, (line, tabs: string) => `\n${tabs}${SETTING}${line}`);
  });
}

export function planSimulatorArchs(root: string) {
  const ios = join(root, "ios");
  if (!existsSync(ios) || !usesDatabase(root)) return { outputs: [] };
  const project = readdirSync(ios).find((name) => name.endsWith(".xcodeproj"));
  if (project === undefined) return { outputs: [] };
  const path = join(ios, project, "project.pbxproj");
  const text = readFileSync(path, "utf8");
  const updated = withSimulatorArchs(text);
  return { outputs: updated === text ? [] : [{ path, text: updated }] };
}
