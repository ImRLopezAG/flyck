import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { CommandResult, Exec } from "../src/cli/doctor-toolchain";

/** A throwaway app folder that tests fill file by file. */
export class Fixture {
  readonly root: string;
  constructor(prefix = "flyck-doctor-") {
    this.root = mkdtempSync(join(tmpdir(), prefix));
  }
  path(...parts: string[]) {
    return join(this.root, ...parts);
  }
  file(path: string, contents: string) {
    const target = join(this.root, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, contents);
    return target;
  }
  json(path: string, value: unknown) {
    return this.file(path, `${JSON.stringify(value, null, 2)}\n`);
  }
  folder(path: string) {
    mkdirSync(join(this.root, path), { recursive: true });
    return join(this.root, path);
  }
  /** An installed package under node_modules. */
  pkg(name: string, version: string, extra: Record<string, unknown> = {}) {
    this.json(`node_modules/${name}/package.json`, { name, version, ...extra });
    return join(this.root, "node_modules", name);
  }
  remove() {
    rmSync(this.root, { recursive: true, force: true });
  }
}

/** A mocked `Exec`: each key is the command line, each value its result or undefined for not installed. */
export function fakeExec(results: Record<string, Partial<CommandResult> | undefined>): Exec & { calls: string[] } {
  const calls: string[] = [];
  const exec = (async (command: string, args: readonly string[]) => {
    const line = [command, ...args].join(" ");
    calls.push(line);
    if (!(line in results)) return undefined;
    const result = results[line];
    return result === undefined ? undefined : { status: 0, stdout: "", stderr: "", ...result };
  }) as Exec & { calls: string[] };
  exec.calls = calls;
  return exec;
}
