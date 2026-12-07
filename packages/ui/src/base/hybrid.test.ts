import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vite-plus/test";

const root = join(import.meta.dirname, "../..");
const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__fixtures__" ? [] : sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });

it("asks for hybrids in the namespace nitro.json generates them in, and nowhere else", () => {
  const [namespace] = JSON.parse(readFileSync(join(root, "nitro.json"), "utf8")).cxxNamespace as string[];
  expect(readFileSync(join(import.meta.dirname, "hybrid.ts"), "utf8")).toContain(`const NAMESPACE = "${namespace}"`);
  const strays = sources(join(root, "src")).filter((file) => {
    const source = readFileSync(file, "utf8");
    // A literal hybrid name in another namespace, or flyck's loader, which asks for flyck's own.
    const names = [...source.matchAll(/getHybridClass\(\s*["'`]([\w$]+)\./g)].map((match) => match[1]);
    return (
      names.some((name) => name !== namespace) || /import \{[^}]*\bloadHybrid\b[^}]*\} from "flyck\/kit"/.test(source)
    );
  });
  expect(strays.map((file) => file.slice(root.length + 1))).toEqual([]);
});
