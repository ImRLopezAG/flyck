import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vite-plus/test";
import { addFeature, ensureNativeDependencies, runGenerator } from "./add";
import { doctorSubscribers } from "./subscribers";
import { discoverModules } from "./discover";
import { runSetup } from "./setup";
import { parseOptions } from "../plugin/options";
import { doctorLinking } from "./linking";
import { contributedLinking } from "./discover";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function fixture() {
  const root = mkdtempSync(join(tmpdir(), "flyck-add-"));
  roots.push(root);
  cpSync(join(import.meta.dirname, "__fixtures__/template"), root, { recursive: true });
  writeFileSync(join(root, "package.json"), JSON.stringify({ dependencies: { flyck: "1.2.3" } }));
  writeFileSync(join(root, "app.json"), JSON.stringify({ bundler: { plugins: ["flyck/plugin"] } }));
  const core = join(root, "node_modules/flyck");
  mkdirSync(core, { recursive: true });
  writeFileSync(join(core, "package.json"), JSON.stringify({ name: "flyck", version: "1.2.3" }));
  return root;
}
function install(root: string, name: string) {
  const folder = join(root, "node_modules", `@flyck/${name}`);
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    join(folder, "package.json"),
    JSON.stringify({ name: `@flyck/${name}`, version: "1.2.3", type: "module", flyck: "./cli.mjs" }),
  );
  writeFileSync(
    join(folder, "cli.mjs"),
    `export const defaultPlugin = "@flyck/${name}/plugin"; export const setup = [{name: "fixture-${name}", run: () => ({written: [], notes: ["${name} configured"]})}];`,
  );
  writeFileSync(
    join(folder, "flyck-module.json"),
    JSON.stringify({
      ios: { module: "FlyckNotifications", appDelegateSubscribers: ["NotificationSubscriber"] },
      android: { activityListeners: ["dev.flyck.NotificationListener"] },
    }),
  );
}

it("installs at the core version, registers once and sets up native subscribers, including on repeat", async () => {
  const root = fixture();
  let installs = 0;
  let setups = 0;
  const hooks = {
    install: () => {
      installs++;
      install(root, "notifications");
    },
    setup: async () => {
      setups++;
      return runSetup(root, parseOptions({}), await discoverModules(root));
    },
    log: () => {},
  };
  await addFeature(root, "notifications", hooks);
  await addFeature(root, "notifications", hooks);
  expect(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).dependencies["@flyck/notifications"]).toBe(
    "1.2.3",
  );
  expect(JSON.parse(readFileSync(join(root, "app.json"), "utf8")).bundler.plugins).toEqual([
    "flyck/plugin",
    "@flyck/notifications/plugin",
  ]);
  expect(installs).toBe(1);
  expect(setups).toBe(2);
  expect(readFileSync(join(root, "ios/App/FlyckSubscribers.swift"), "utf8")).toContain("NotificationSubscriber()");
  expect(
    readFileSync(join(root, "android/app/src/main/java/dev/flyck/generated/FlyckSubscribers.kt"), "utf8"),
  ).toContain("dev.flyck.NotificationListener()");
  expect(doctorSubscribers(root)).toEqual([]);
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  delete manifest.dependencies["@flyck/notifications"];
  writeFileSync(join(root, "package.json"), JSON.stringify(manifest));
  expect(doctorSubscribers(root).join("\n")).toContain("flyck setup");
});

it("installs telemetry but prints its default native plugin instead of registering it", async () => {
  const root = fixture();
  const messages: string[] = [];
  await addFeature(root, "telemetry", {
    install: () => install(root, "telemetry"),
    setup: async () => ({ written: [], notes: [] }),
    log: (message) => messages.push(message),
  });
  expect(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).dependencies["@flyck/telemetry"]).toBe("1.2.3");
  expect(JSON.parse(readFileSync(join(root, "app.json"), "utf8")).bundler.plugins).toEqual(["flyck/plugin"]);
  expect(messages.join("\n")).toContain("@flyck/telemetry/plugin");
});

it("runs discovered writers before icons and generates subscribers before icons", () => {
  const root = fixture();
  const events: string[] = [];
  runSetup(root, parseOptions({}), [
    {
      name: "fixture",
      module: {
        setup: [
          {
            name: "icons",
            run: () => {
              expect(readFileSync(join(root, "ios/App/FlyckSubscribers.swift"), "utf8")).toContain(
                "FlyckSubscriberList",
              );
              events.push("icons");
              return { written: [], notes: [] };
            },
          },
          {
            name: "permissions",
            after: ["notifications"],
            run: () => {
              events.push("permissions");
              return { written: [], notes: [] };
            },
          },
          {
            name: "notifications",
            after: ["activity"],
            run: () => {
              events.push("notifications");
              return { written: [], notes: [] };
            },
          },
          {
            name: "activity",
            run: () => {
              events.push("activity");
              return { written: [], notes: [] };
            },
          },
        ],
      },
    },
  ]);
  expect(events).toEqual(["activity", "notifications", "permissions", "icons"]);
});

it("doctor accepts a contributed callback scheme while reporting an unknown scheme", () => {
  const root = fixture();
  const modules = [{ name: "maps", module: { linking: () => ({ schemes: ["maps-callback"] }) } }];
  const linking = contributedLinking(root, undefined, modules);
  runSetup(root, parseOptions({}), modules);
  expect(doctorLinking(root, linking)).toEqual([]);
  const plist = join(root, "ios/App/Info.plist");
  writeFileSync(
    plist,
    readFileSync(plist, "utf8").replace("<string>maps-callback</string>", "<string>unknown</string>"),
  );
  expect(doctorLinking(root, linking).join("\n")).toContain("unknown");
});

it("promotes native dependencies installed transitively in an isolated package layout", () => {
  const root = fixture();
  for (const name of ["ui", "style"]) {
    const folder = join(root, "node_modules/flyck/node_modules/@flyck", name);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "package.json"), JSON.stringify({ name: `@flyck/${name}`, version: "1.2.3" }));
  }
  expect(ensureNativeDependencies(root)).toEqual([join(root, "package.json")]);
  expect(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).dependencies).toEqual({
    flyck: "1.2.3",
    "@flyck/ui": "1.2.3",
    "@flyck/style": "1.2.3",
  });
  expect(ensureNativeDependencies(root)).toEqual([]);
});

/** A workspace whose app takes flyck as `workspace:*`; `members` are extra local packages and their versions. */
function workspace(members: Record<string, string>) {
  const top = mkdtempSync(join(tmpdir(), "flyck-add-ws-"));
  roots.push(top);
  writeFileSync(join(top, "package.json"), JSON.stringify({ private: true, workspaces: ["apps/*", "packages/*"] }));
  const root = join(top, "apps/app");
  mkdirSync(root, { recursive: true });
  cpSync(join(import.meta.dirname, "__fixtures__/template"), root, { recursive: true });
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "app", dependencies: { flyck: "workspace:*" } }));
  writeFileSync(join(root, "app.json"), JSON.stringify({ bundler: { plugins: ["flyck/plugin"] } }));
  for (const [name, version] of Object.entries({ flyck: "1.2.3", ...members })) {
    const folder = join(top, "packages", name.replace("@flyck/", ""));
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "package.json"), JSON.stringify({ name, version }));
  }
  // The package manager links the core into the workspace root.
  mkdirSync(join(top, "node_modules"), { recursive: true });
  cpSync(join(top, "packages/flyck"), join(top, "node_modules/flyck"), { recursive: true });
  return root;
}
function workspaceHooks(root: string, version = "1.2.3") {
  const hooks = {
    installs: 0,
    install: () => {
      hooks.installs++;
      install(root, "notifications");
      const manifest = join(root, "node_modules/@flyck/notifications/package.json");
      writeFileSync(manifest, JSON.stringify({ ...JSON.parse(readFileSync(manifest, "utf8")), version }));
    },
    setup: async () => ({ written: [], notes: [] }),
    log: () => {},
  };
  return hooks;
}
const dependencies = (root: string) => JSON.parse(readFileSync(join(root, "package.json"), "utf8")).dependencies;

it("writes the workspace protocol only for a feature the workspace contains at the core version", async () => {
  const root = workspace({ "@flyck/notifications": "1.2.3", "@flyck/ui": "1.2.3" });
  mkdirSync(join(root, "node_modules/@flyck/ui"), { recursive: true });
  writeFileSync(
    join(root, "node_modules/@flyck/ui/package.json"),
    JSON.stringify({ name: "@flyck/ui", version: "1.2.3" }),
  );
  const hooks = workspaceHooks(root);
  await addFeature(root, "notifications", hooks);
  await addFeature(root, "notifications", hooks);
  expect(hooks.installs).toBe(1);
  expect(dependencies(root)).toEqual({ flyck: "workspace:*", "@flyck/notifications": "workspace:*" });
  ensureNativeDependencies(root);
  expect(dependencies(root)["@flyck/ui"]).toBe("workspace:*");
});

it("takes a feature the workspace lacks from the registry at the exact core version", async () => {
  const root = workspace({});
  mkdirSync(join(root, "node_modules/@flyck/style"), { recursive: true });
  writeFileSync(
    join(root, "node_modules/@flyck/style/package.json"),
    JSON.stringify({ name: "@flyck/style", version: "1.2.3" }),
  );
  const hooks = workspaceHooks(root);
  await addFeature(root, "notifications", hooks);
  await addFeature(root, "notifications", hooks);
  expect(hooks.installs).toBe(1);
  expect(dependencies(root)["@flyck/notifications"]).toBe("1.2.3");
  ensureNativeDependencies(root);
  expect(dependencies(root)["@flyck/style"]).toBe("1.2.3");
});

it("refuses a local feature whose version differs from the core, before installing", async () => {
  const root = workspace({ "@flyck/notifications": "9.0.0" });
  const hooks = workspaceHooks(root, "9.0.0");
  await expect(addFeature(root, "notifications", hooks)).rejects.toThrow(/9\.0\.0.*1\.2\.3|1\.2\.3.*9\.0\.0/);
  expect(hooks.installs).toBe(0);
  expect(dependencies(root)["@flyck/notifications"]).toBeUndefined();
});

it("refuses a local ui package whose version differs from the core", () => {
  const root = workspace({ "@flyck/ui": "9.0.0" });
  mkdirSync(join(root, "node_modules/@flyck/ui"), { recursive: true });
  writeFileSync(
    join(root, "node_modules/@flyck/ui/package.json"),
    JSON.stringify({ name: "@flyck/ui", version: "9.0.0" }),
  );
  expect(() => ensureNativeDependencies(root)).toThrow(/9\.0\.0/);
});

it("does not report success when the installed version differs from the requested one", async () => {
  const root = fixture();
  const hooks = workspaceHooks(root, "9.0.0");
  await expect(addFeature(root, "notifications", hooks)).rejects.toThrow(/9\.0\.0/);
});

it("adds a feature without a CLI declaration as a dependency only", async () => {
  const root = fixture();
  const messages: string[] = [];
  await addFeature(root, "forms", {
    install: () => {
      const folder = join(root, "node_modules/@flyck/forms");
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, "package.json"), JSON.stringify({ name: "@flyck/forms", version: "1.2.3" }));
    },
    setup: async () => ({ written: [], notes: [] }),
    log: (message) => messages.push(message),
  });
  expect(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).dependencies["@flyck/forms"]).toBe("1.2.3");
  expect(JSON.parse(readFileSync(join(root, "app.json"), "utf8")).bundler.plugins).toEqual(["flyck/plugin"]);
  expect(messages.join("\n")).toContain("@flyck/forms@1.2.3 is installed");
});

it("puts package.json back when the install fails, as for a misspelt feature", async () => {
  const root = fixture();
  const before = readFileSync(join(root, "package.json"), "utf8");
  await expect(
    addFeature(root, "notificatons", {
      install: () => {
        throw new Error("404 Not Found");
      },
      setup: async () => ({ written: [], notes: [] }),
      log: () => {},
    }),
  ).rejects.toThrow("404");
  expect(readFileSync(join(root, "package.json"), "utf8")).toBe(before);
});

it("flyck add <kind> <name> runs the generator an installed package contributes", async () => {
  const calls: string[] = [];
  const modules = [
    {
      name: "@flyck/activity",
      module: {
        generators: [
          {
            name: "widget",
            argument: "<name>",
            description: "",
            run: (_root: string, name: string) => {
              calls.push(name);
              return { written: ["ios/ScoreWidget/ScoreWidget.swift"], notes: [] };
            },
          },
        ],
      },
    },
  ];
  expect(await runGenerator("/app", "widget", "score", modules)).toEqual({
    written: ["ios/ScoreWidget/ScoreWidget.swift"],
    notes: [],
  });
  expect(calls).toEqual(["score"]);
});

it("flyck add widget names the package to add when it is missing", async () => {
  await expect(runGenerator("/app", "widget", "score", [])).rejects.toThrow(
    "flyck add widget needs @flyck/activity. Run `flyck add activity` first.",
  );
  await expect(runGenerator("/app", "gadget", "x", [])).rejects.toThrow('No installed package adds "gadget"');
});
