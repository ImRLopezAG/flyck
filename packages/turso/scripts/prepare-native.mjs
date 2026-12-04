import { createRequire } from "node:module";
import { mkdirSync, rmSync, symlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
const upstream = dirname(require.resolve("@tursodatabase/sync-react-native/package.json"));
mkdirSync(join(root, "vendor"), { recursive: true });
for (const name of ["cpp", "libs"]) {
  const destination = join(root, "vendor", name);
  rmSync(destination, { recursive: true, force: true });
  symlinkSync(join(upstream, name), destination, "dir");
}
