import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { expect, it } from "vite-plus/test";

// The native side of `stockImports.test.ts`: published Kotlin and Swift must compile against stock
// Nitro UI from npm, so none may name a class, function or member only our `patches/` add. Patched
// runtime behaviour is reached by reflection, from the helpers allowlisted here, which degrade to a
// no-op with one warning when stock lacks it.
const repo = join(import.meta.dirname, "../../../..");

/** Files that reach patch-only Nitro UI code by reflection, by its name in a string. */
const reflectionHelpers = new Set(["packages/flyck/android/src/main/java/com/margelo/nitro/flyck/PatchedNitroUi.kt"]);

interface Added {
  /** Top-level types and objects a patch adds, referenced by bare name. */
  types: Set<string>;
  /** Members a patch adds to stock or new types, referenced as `.name`. */
  members: Set<string>;
}

/** Kotlin packages and Swift modules of each Nitro UI package, as importing code names them. */
interface Scope {
  pkg: string;
  kotlin: Set<string>;
  swift: Set<string>;
  added: Added;
}

const declaration =
  /^(\s*)((?:(?:public|internal|open|final|override|static|class|data|sealed|inline|const|lateinit|@objc|@MainActor|@Volatile|fileprivate|private|protected)\s+)*)(class|object|interface|enum|struct|protocol|typealias|fun|func|val|var|let)\s+`?([A-Za-z_]\w*)/;

function stripCode(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/.*$/gm, " ")
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""');
}

function patchScopes(): Scope[] {
  const scopes: Scope[] = [];
  const patches = join(repo, "patches");
  for (const file of readdirSync(patches)) {
    if (!file.startsWith("nitro-ui-") || !file.endsWith(".patch")) continue;
    const scope: Scope = {
      pkg: basename(file).split("@")[0]!,
      kotlin: new Set(),
      swift: new Set(),
      added: { types: new Set(), members: new Set() },
    };
    // Declarations on removed or unchanged lines exist in stock, per file.
    const before = new Map<string, Set<string>>();
    const after: { path: string; name: string; indent: number; hidden: boolean }[] = [];
    // Files a patch creates; their members are reached only through their types.
    const created = new Set<string>();
    let path: string | null = null;
    for (const line of readFileSync(join(patches, file), "utf8").split("\n")) {
      const header = /^\+\+\+ b\/(.*)$/.exec(line);
      if (header) {
        path = /\.(kt|swift)$/.test(header[1]!) && !header[1]!.includes("nitrogen/generated") ? header[1]! : null;
        if (path?.endsWith(".kt")) {
          const kotlinPackage = /\/java\/(.*)\/[^/]+\.kt$/.exec(path);
          if (kotlinPackage) scope.kotlin.add(kotlinPackage[1]!.replaceAll("/", "."));
        } else if (path) {
          const module = /^Sources\/(\w+)\//.exec(path);
          if (module) scope.swift.add(module[1]!);
        }
        continue;
      }
      if (path && line.startsWith("@@ -0,0 ")) created.add(path);
      if (!path || line.startsWith("---") || line.startsWith("@@")) continue;
      const match = declaration.exec(line.slice(1));
      if (!match) continue;
      const name = match[4]!;
      if (line[0] === "+") {
        after.push({ path, name, indent: match[1]!.length, hidden: /\b(private|fileprivate)\b/.test(match[2]!) });
      } else {
        const names = before.get(path) ?? new Set<string>();
        names.add(name);
        before.set(path, names);
      }
    }
    for (const { path: where, name, indent, hidden } of after) {
      if (hidden || before.get(where)?.has(name)) continue;
      if (indent === 0 && /^[A-Z]/.test(name)) scope.added.types.add(name);
      // A member of a stock type, not a local: one indent level into a type body.
      else if (indent === 2 && !created.has(where)) scope.added.members.add(name);
    }
    scopes.push(scope);
  }
  return scopes;
}

function nativeFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      if (!["node_modules", "build", "generated", "test", "__fixtures__", ".nitro"].includes(entry)) {
        files.push(...nativeFiles(path));
      }
    } else if (/\.(kt|swift)$/.test(entry)) {
      files.push(path);
    }
  }
  return files;
}

/** Each offending reference in published native source, as `file: name (package)`. */
function offenders(): string[] {
  const scopes = patchScopes();
  const found: string[] = [];
  const packages = join(repo, "packages");
  for (const pkg of readdirSync(packages)) {
    if (pkg === "examples" || !statSync(join(packages, pkg)).isDirectory()) continue;
    for (const file of nativeFiles(join(packages, pkg))) {
      const where = relative(repo, file);
      if (reflectionHelpers.has(where)) continue;
      const raw = readFileSync(file, "utf8");
      const code = stripCode(raw);
      const own = new Set(
        code
          .split("\n")
          .map((line) => declaration.exec(line)?.[4])
          .filter(Boolean),
      );
      for (const scope of scopes) {
        const kotlinImport = [...scope.kotlin].some(
          (name) => code.includes(`import ${name}.`) || code.includes(`${name}.`),
        );
        const swiftImport = [...scope.swift].some((name) => new RegExp(`^import ${name}$`, "m").test(code));
        if (!kotlinImport && !swiftImport) continue;
        for (const type of scope.added.types) {
          if (new RegExp(`\\b${type}\\b`).test(code)) found.push(`${where}: ${type} (${scope.pkg})`);
        }
        for (const member of scope.added.members) {
          if (own.has(member)) continue;
          if (new RegExp(`\\.${member}\\b(?!\\s*=)`).test(code)) found.push(`${where}: .${member} (${scope.pkg})`);
        }
      }
    }
  }
  return found;
}

it("collects the native declarations our Nitro UI patches add", () => {
  const scopes = patchScopes();
  const runtime = scopes.find((scope) => scope.pkg === "nitro-ui-runtime");
  const renderer = scopes.find((scope) => scope.pkg === "nitro-ui-renderer");
  expect(runtime?.added.types.has("NitroRuntimeHost")).toBe(true);
  expect(runtime?.kotlin.has("com.margelo.nitroui.runtime")).toBe(true);
  expect(renderer?.added.types.has("MaterialSeed")).toBe(true);
  // Members added to stock types, such as `JSRuntime.isOpen`, count; locals don't.
  expect(runtime?.added.members.has("isOpen")).toBe(true);
  expect(renderer?.added.members.has("parent")).toBe(false);
  // Stock declarations a patch only edits are not patch-only.
  expect(renderer?.added.types.has("ViewState")).toBe(false);
});

it("no published Kotlin or Swift references a declaration only our Nitro UI patches add", () => {
  expect(offenders()).toEqual([]);
});
