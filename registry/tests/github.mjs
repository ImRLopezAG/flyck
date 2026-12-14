// Opt-in integration test for a published checkout. Run from the repository root.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const sha = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const { items } = JSON.parse(readFileSync("registry.json", "utf8"));
for (const engine of ["tailwind", "stylex"]) {
  const root = mkdtempSync(join(tmpdir(), "flyck-shadcn-"));
  try {
    cpSync("packages/create-flyck/template", root, { recursive: true });
    const catalog = items.filter((item) => item.name.endsWith("-" + engine));
    const addresses = catalog.map((item) => "ImRLopezAG/flyck/" + item.name + "#" + sha);
    const add = (...args) =>
      execFileSync("npx", ["--yes", "shadcn@4.24.1", "add", "-y", ...args], { cwd: root, stdio: "inherit" });
    const initial = readdirSync(root, { recursive: true }).sort((a, b) => a.localeCompare(b));
    add(...addresses);
    const targets = new Map(catalog.flatMap((item) => item.files.map((file) => [file.target, file.path])));
    for (const [target, source] of targets) {
      assert.equal(readFileSync(join(root, target), "utf8"), readFileSync(source, "utf8"), target);
    }
    assert.deepEqual(
      readdirSync(root, { recursive: true }).sort((a, b) => a.localeCompare(b)),
      [...initial, "src/components", "src/components/ui", ...targets.keys()].sort((a, b) => a.localeCompare(b)),
    );
    assert.equal(
      readFileSync(join(root, "package.json"), "utf8"),
      readFileSync("packages/create-flyck/template/package.json", "utf8"),
    );
    const config = join(root, "check.json");
    writeFileSync(
      config,
      JSON.stringify({
        extends: resolve("registry/tsconfig.json"),
        compilerOptions: {
          rootDirs: ["src/components/ui"],
          typeRoots: [resolve("node_modules/@types")],
        },
        include: ["src/components/ui"],
      }),
    );
    execFileSync("node_modules/.bin/tsc", ["-p", config], { stdio: "inherit" });
    const button = addresses.find((address) => address.includes("/button-"));
    add(button);
    const file = join(root, "src/components/ui/button.tsx");
    appendFileSync(file, "\n// local customization\n");
    cpSync("registry/tests/components.json", join(root, "components.json"));
    const preview = execFileSync("npx", ["--yes", "shadcn@4.24.1", "add", button, "--dry-run"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
    });
    assert.match(preview, /button\.tsx\s+overwrite/);
    assert.ok(readFileSync(file, "utf8").endsWith("// local customization\n"));
    console.log(engine, "verified at", sha);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
