/** Runs one command in the app folder, throwing when it fails. */
export type Runner = (cwd: string, command: string, args: string[]) => void;

/**
 * Characters double quotes don't keep literal in both Windows shells: cmd.exe expands `%VAR%` and
 * `!VAR!`, while PowerShell escapes with a backtick, matches `[…]` as a wildcard and closes the
 * string at a curly double quote and expands `$name` and `$(…)`.
 */
const WINDOWS_UNQUOTABLE = /[%!`$[\]\u201c-\u201e]/;

/**
 * The line of the CLI's instructions that enters the app folder: a `cd` command, or on Windows a
 * plain instruction when no quoting of the name works in both cmd.exe and PowerShell.
 */
export function directoryCommand(where: string, platform = process.platform): string {
  if (platform === "win32") {
    if (WINDOWS_UNQUOTABLE.test(where)) return `Open this folder in your terminal: ${where}`;
    return `cd ${/^[\w+.:/\\-]+$/.test(where) ? where : `"${where}"`}`;
  }
  const path = where.startsWith("-") ? `./${where}` : where;
  const word = /^[\w@%+=:,./-]+$/.test(path) ? path : `'${path.replaceAll("'", `'\\''`)}'`;
  return `cd ${word}`;
}

/** The steps that finish an app's setup, as lines to follow from `where`'s parent. */
export function setupCommands(
  where: string,
  manager: string,
  exec: readonly string[],
  platform = process.platform,
): string[] {
  return [directoryCommand(where, platform), `${manager} install`, `${exec.join(" ")} flyck setup`];
}

/**
 * Installs dependencies and runs `flyck setup`. When a step fails the folder is kept, since it
 * already holds the app (and possibly a partial node_modules worth reusing): rerunning the
 * starter would stop at "not empty", so the error says how to resume instead.
 */
export function installApp(root: string, where: string, manager: string, exec: readonly string[], run: Runner) {
  try {
    run(root, manager, ["install"]);
    run(root, exec[0]!, [...exec.slice(1), "flyck", "setup"]);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `${reason}\n\nThe app was created in ${where}, but its setup didn't finish. Fix the problem above, then resume with:\n  ${setupCommands(where, manager, exec).join("\n  ")}`,
      { cause: error },
    );
  }
}
