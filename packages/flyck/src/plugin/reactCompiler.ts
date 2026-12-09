import { isAbsolute, join, normalize, sep } from "node:path";
import type { Plugin } from "rolldown";
import type { ReactCompilerOption } from "./options";

/** The directive the React Compiler skips a file for. Kept on the first line, so line numbers stay right. */
export const NO_MEMO = `"use no memo";`;

/**
 * The files of the app the React Compiler must skip, or undefined when it compiles all of them.
 * `false` skips every app file (the app root, minus node_modules); `{ exclude }` skips those paths,
 * relative to the source folder.
 */
export function compilerExclusions(
  root: string,
  srcFolder: string,
  option: ReactCompilerOption | undefined,
): string[] | undefined {
  if (option === undefined || option === true) return undefined;
  if (option === false) return [root + sep];
  const paths = option.exclude ?? [];
  if (paths.length === 0) return undefined;
  return paths.map((path) => normalize(isAbsolute(path) ? path : join(srcFolder, path)));
}

/**
 * Applies `reactCompiler` to the app's own files. NitroUI's bundler runs the React Compiler after
 * the app's plugins on every file outside node_modules, in dev and release alike, and skips a
 * file whose first statement is "use no memo". This plugin adds that directive to excluded files,
 * so the option means the same thing in both builds.
 */
export function reactCompilerPlugin(
  root: string,
  srcFolder: string,
  option: ReactCompilerOption | undefined,
): Plugin | undefined {
  const excluded = compilerExclusions(root, srcFolder, option);
  if (excluded === undefined) return undefined;
  const matches = (file: string) =>
    excluded.some((path) => file === path || file.startsWith(path.endsWith(sep) ? path : path + sep));
  return {
    name: "flyck:react-compiler",
    onLog(_level, log) {
      if (log.code === "MODULE_LEVEL_DIRECTIVE" && log.message.includes("use no memo")) return false;
      return undefined;
    },
    transform(code, id) {
      const file = id.split("?")[0]!;
      if (!/\.[cm]?[jt]sx?$/.test(file) || file.includes(`${sep}node_modules${sep}`)) return null;
      if (!matches(file) || code.startsWith(NO_MEMO)) return null;
      return { code: NO_MEMO + code, map: null };
    },
  };
}
