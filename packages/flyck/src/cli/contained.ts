import { existsSync, lstatSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";

const within = (root: string, path: string) => {
  const rel = relative(root, path);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
};

const exists = (path: string) => {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
};

/**
 * Throws unless `path`, and every part of it that already exists, is inside the app's real root.
 * Run before each generated write or removal, so a symlinked folder or file can never send one
 * outside the app.
 */
export function assertContained(root: string, path: string): void {
  const absolute = resolve(root, path);
  const fail = () => {
    throw new Error(`${relative(root, absolute) || absolute} is outside the app folder (a symlink leads out of it).`);
  };
  if (!within(resolve(root), absolute)) fail();
  const realRoot = realpathSync(root);
  // The file itself: a symlink, even one that dangles, must resolve inside the root.
  if (exists(absolute) && lstatSync(absolute).isSymbolicLink()) {
    if (!existsSync(absolute) || !within(realRoot, realpathSync(absolute))) fail();
  }
  // The nearest existing folder resolves every symlink above the file.
  let folder = dirname(absolute);
  while (!exists(folder)) folder = dirname(folder);
  if (!existsSync(folder) || !within(realRoot, realpathSync(folder))) fail();
}
