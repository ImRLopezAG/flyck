/** Runs one command in the app folder, throwing when it fails. */
export type Runner = (cwd: string, command: string, args: string[]) => void;

/** `text` as one POSIX shell word: unchanged when every character is safe, else single-quoted. */
function shellWord(text: string): string {
  return /^[\w@%+=:,./-]+$/.test(text) ? text : `'${text.replaceAll("'", `'\\''`)}'`;
}

/** The commands that finish an app's setup, as shell lines run from `where`'s parent. */
export function setupCommands(where: string, manager: string, exec: readonly string[]): string[] {
  return [`cd ${shellWord(where)}`, `${manager} install`, `${exec.join(" ")} flyck setup`];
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
