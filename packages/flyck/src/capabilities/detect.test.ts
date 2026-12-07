import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { defineCapability, getCapability, listCapabilities, nitroModule, provideNitroModule } from "./define";
import { compareVersions, detectCapability, isCapabilitySupported, resetCapabilityDetection } from "./detect";
import { capabilityTable } from "./table";

const base = { package: "nitro-ui-navigation", summary: "test" } as const;

describe("capability detection", () => {
  const cleanups: (() => void)[] = [];
  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
    resetCapabilityDetection();
  });

  it("trusts a probe that finds the support, whatever the version", () => {
    expect(
      detectCapability(
        { ...base, id: "a", probe: () => true, minVersion: "9.0.0" },
        { "nitro-ui-navigation": "0.4.0" },
      ),
    ).toEqual({
      supported: true,
      via: "probe",
    });
  });

  it("falls back to the installed version when the probe finds nothing", () => {
    const definition = { ...base, id: "a", probe: () => false, minVersion: "0.5.0" };
    expect(detectCapability(definition, { "nitro-ui-navigation": "0.4.0" })).toEqual({
      supported: false,
      via: "version",
    });
    expect(detectCapability(definition, { "nitro-ui-navigation": "0.5.1" })).toEqual({
      supported: true,
      via: "version",
    });
  });

  it("is unsupported when neither the probe nor a release has it", () => {
    expect(detectCapability({ ...base, id: "a", probe: () => false }, { "nitro-ui-navigation": "0.4.0" })).toEqual({
      supported: false,
      via: "probe",
    });
    expect(detectCapability({ ...base, id: "a" }, {})).toEqual({ supported: false, via: "none" });
  });

  it("treats a throwing probe as finding nothing", () => {
    const probe = () => {
      throw new Error("no native module");
    };
    expect(detectCapability({ ...base, id: "a", probe }).supported).toBe(false);
  });

  it("probes once and remembers the answer", () => {
    let calls = 0;
    if (nitroModule("nitro-ui-renderer") === undefined) provideNitroModule("nitro-ui-renderer", {});
    cleanups.push(
      defineCapability({ ...base, package: "nitro-ui-renderer", id: "test:counted", probe: () => (calls++, true) }),
    );
    expect(isCapabilitySupported("test:counted")).toBe(true);
    expect(isCapabilitySupported("test:counted")).toBe(true);
    expect(calls).toBe(1);
  });

  it("treats an undefined capability as stock behaviour", () => {
    expect(isCapabilitySupported("test:not-defined")).toBe(true);
  });

  it("rejects a capability defined twice", () => {
    cleanups.push(defineCapability({ ...base, id: "test:twice" }));
    expect(() => defineCapability({ ...base, id: "test:twice" })).toThrow(/already defined/);
  });

  it("compares versions numerically", () => {
    expect(compareVersions("0.10.0", "0.9.0")).toBeGreaterThan(0);
    expect(compareVersions("0.4.0", "0.4.0-beta.1")).toBe(0);
    expect(compareVersions("v1.0.0", "1.0.1")).toBeLessThan(0);
  });

  /** A module exporting a function for each runtime export the package's `src/index.ts` names. */
  const moduleFrom = (source: string) => {
    const names = [...source.matchAll(/export \{([^}]*)\}/g)]
      .flatMap((match) => match[1]!.split(","))
      .map((name) => name.trim())
      .filter((name) => name !== "" && !name.startsWith("type "))
      .map((name) => name.split(/\s+as\s+/).at(-1)!);
    return Object.fromEntries(names.map((name) => [name, () => {}]));
  };
  const probed = () =>
    capabilityTable.filter((row) => row.probe !== undefined && row.package === "nitro-ui-navigation");

  it("detects every gated navigation feature in the workspace's patched nitro-ui-navigation", () => {
    const require = createRequire(import.meta.url);
    const root = dirname(require.resolve("nitro-ui-navigation/package.json"));
    const previous = nitroModule("nitro-ui-navigation");
    provideNitroModule("nitro-ui-navigation", moduleFrom(readFileSync(join(root, "src/index.ts"), "utf8")));
    cleanups.push(() => provideNitroModule("nitro-ui-navigation", previous ?? {}));
    expect(listCapabilities().map((row) => row.id)).toEqual(
      expect.arrayContaining(capabilityTable.map((row) => row.id)),
    );
    for (const row of probed()) expect([row.id, isCapabilitySupported(row.id)]).toEqual([row.id, true]);
    expect(getCapability("headerSearch")?.pr).toBe("https://github.com/margelo/nitro-ui/pull/1254");
  });

  it("detects none of them in stock nitro-ui-navigation 0.4.0", () => {
    // Stock 0.4.0's src/index.ts runtime exports.
    const stock =
      moduleFrom(`export { BaseNavigationContainer as NavigationContainer, useNavigation, useRoute } from '@react-navigation/core'
export { createBottomTabNavigator } from './createBottomTabNavigator'
export { createSplitNavigator } from './createSplitNavigator'
export { createStackNavigator } from './createStackNavigator'
export { defaultBackTransition, zoomBackTransition } from './androidBackTransitions'
export { AndroidBackSwipeEdge } from './specs/AndroidBackTransition'
export { SharedElement } from './SharedElement'
export { useSplitView } from './useSplitView'`);
    const previous = nitroModule("nitro-ui-navigation");
    provideNitroModule("nitro-ui-navigation", stock);
    cleanups.push(() => provideNitroModule("nitro-ui-navigation", previous ?? {}));
    for (const row of probed()) expect([row.id, isCapabilitySupported(row.id)]).toEqual([row.id, false]);
  });

  it("never gates a protecting option", () => {
    const options = capabilityTable.flatMap((row) => row.options ?? []);
    expect(options).not.toContain("biometric");
    expect(options).not.toContain("permissions");
  });
});
