import { closeSync, fstatSync, lstatSync, openSync, readSync, realpathSync, constants } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

/** The largest project file the tools read: config and manifests, never sources in bulk. */
export const MAX_FILE_BYTES = 256 * 1024;

/**
 * A project-derived string made safe to show an agent: control characters (newlines included, so a
 * value can't start a fake heading or message) become spaces, and the length is capped.
 */
export function clean(value: string, max = 200): string {
  // eslint-disable-next-line no-control-regex
  const flat = value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, " ");
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/** True when `path` is `root` or inside it, both already absolute and resolved. */
export function within(root: string, path: string): boolean {
  const inside = relative(root, path);
  return inside === "" || (!inside.startsWith(`..${sep}`) && inside !== ".." && !isAbsolute(inside));
}

/**
 * The project a tool may look at: the real path of the folder it was started in. Every path is
 * checked against it after resolving links, so a link that leads outside is never followed. A file
 * read is checked again after it is opened, so a folder swapped for such a link during the read is
 * refused as well. This is a best effort against a process changing the project while it is read:
 * a hard link to an outside file, a folder swapped back and forth more than once during one read,
 * and a folder swapped during a directory listing are not caught.
 */
export class ProjectRoot {
  readonly path: string;
  constructor(path: string) {
    this.path = realpathSync(resolve(path));
  }

  /** `path` (relative to the root) as an absolute path, or undefined when it resolves outside. */
  resolve(path: string): string | undefined {
    if (path.includes("\0")) return undefined;
    const target = resolve(this.path, path);
    if (!within(this.path, target)) return undefined;
    // A missing path is judged by its nearest existing folder, which may itself be a link outside.
    let existing = target;
    const missing: string[] = [];
    for (;;) {
      try {
        const real = join(realpathSync(existing), ...missing);
        return within(this.path, real) ? real : undefined;
      } catch {
        if (dirname(existing) === existing) return undefined;
        missing.unshift(basename(existing));
        existing = dirname(existing);
      }
    }
  }

  /** The path shown to agents: relative to the root, with forward slashes, cleaned. */
  display(path: string): string {
    return clean(relative(this.path, path).split(sep).join("/") || ".", 300);
  }

  /** True when `path` is an existing directory inside the root, reached without leaving it. */
  isDirectory(path: string): boolean {
    const real = this.resolve(path);
    if (real === undefined) return false;
    try {
      return lstatSync(real).isDirectory();
    } catch {
      return false;
    }
  }

  /** True when `path` is an existing regular file inside the root. */
  isFile(path: string): boolean {
    const real = this.resolve(path);
    if (real === undefined) return false;
    try {
      return lstatSync(real).isFile();
    } catch {
      return false;
    }
  }

  /**
   * A small regular file inside the root as text. Returns undefined when it is missing, outside,
   * not a regular file, or larger than `MAX_FILE_BYTES`; never throws for a hostile path.
   */
  readText(path: string): string | undefined {
    const real = this.resolve(path);
    if (real === undefined) return undefined;
    let fd: number | undefined;
    try {
      // O_NOFOLLOW guards the last component against a link swapped in after the check above.
      fd = openSync(real, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
      const stat = fstatSync(fd);
      if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return undefined;
      // A folder on the way may have been swapped for a link between the check and the open, which
      // O_NOFOLLOW does not catch: the opened file must still be the one the path resolves to now.
      // Bytes are read only from this descriptor, so a swap back after this check gains nothing.
      const again = this.resolve(path);
      if (again === undefined) return undefined;
      const now = lstatSync(again);
      if (now.dev !== stat.dev || now.ino !== stat.ino) return undefined;
      const buffer = new Uint8Array(stat.size);
      let read = 0;
      while (read < stat.size) {
        const count = readSync(fd, buffer, read, stat.size - read, read);
        if (count === 0) break;
        read += count;
      }
      return new TextDecoder().decode(buffer.subarray(0, read));
    } catch {
      return undefined;
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  }

  /** A JSON file inside the root, parsed. `undefined` when unreadable; `error` when not JSON. */
  readJson(path: string): { value: unknown } | { error: string } | undefined {
    const text = this.readText(path);
    if (text === undefined) return undefined;
    try {
      return { value: JSON.parse(text.replace(/^\ufeff/, "")) as unknown };
    } catch (error) {
      return { error: clean((error as Error).message) };
    }
  }
}

/** A plain object with own properties only; anything else (arrays, null, primitives) is undefined. */
export function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/** An own string property, never one inherited through a prototype. */
export function ownString(object: Record<string, unknown> | undefined, key: string): string | undefined {
  if (object === undefined || !Object.hasOwn(object, key)) return undefined;
  const value = object[key];
  return typeof value === "string" ? value : undefined;
}
