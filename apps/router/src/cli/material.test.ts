import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { colorsXml, doctorMaterial, lightXml, materialRoles, parseThemeSeeds, planMaterial } from "./material";
import { parseOptions } from "../plugin/options";
import { runSetup } from "./setup";
import { themePlugin } from "../plugin/theme";
import { applySplash } from "./splash";
import deviceRoles from "./__fixtures__/material-roles.device.json";

const fixture = join(import.meta.dirname, "__fixtures__/app");
let root: string;
const res = (path: string) => join(root, "android/app/src/main/res", path);
const read = (path: string) => readFileSync(res(path), "utf8");

const theme = (primary: string) => `import { defineTheme } from "nitro-router";
const colors = { primary: { ios: "systemBlue", android: "${primary}" }, background: "surface" };
export default defineTheme({ light: colors, dark: colors });
`;

const styles = (lightBars: boolean) => `<resources>
  <style name="NitroUITheme" parent="Theme.Material3.DayNight.NoActionBar">
    <item name="android:windowLightStatusBar">${lightBars}</item>
  </style>
</resources>
`;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "nitro-router-material-"));
  cpSync(fixture, root, { recursive: true });
  mkdirSync(join(root, "src"), { recursive: true });
  writeFileSync(join(root, "src/theme.ts"), theme("#2E7D32"));
  for (const [folder, light] of [
    ["values", true],
    ["values-night", false],
  ] as const) {
    mkdirSync(res(folder), { recursive: true });
    writeFileSync(res(`${folder}/styles.xml`), styles(light));
  }
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("Material colour resources", () => {
  test("match the roles Android's Material library computes on a device, for each seed and scheme", () => {
    for (const [seed, schemes] of Object.entries(
      deviceRoles as Record<string, Record<string, Record<string, string>>>,
    )) {
      for (const [scheme, roles] of Object.entries(schemes)) {
        const generated = materialRoles(seed, scheme === "dark");
        for (const [attribute, expected] of Object.entries(roles)) {
          expect(`${seed} ${scheme} ${attribute} #${generated[attribute]!.toString(16).toUpperCase()}`).toBe(
            `${seed} ${scheme} ${attribute} ${expected.toUpperCase()}`,
          );
        }
      }
    }
  });

  test("cover every role in both schemes, and the theme points each attribute at its colour", () => {
    const light = lightXml("#2E7D32");
    const dark = colorsXml("#2E7D32", true);
    for (const role of [
      "primary",
      "on_primary",
      "tertiary_container",
      "surface_container_highest",
      "primary_fixed",
      "surface_inverse",
    ]) {
      expect(light).toContain(`<color name="nitro_router_md_${role}">`);
      expect(dark).toContain(`<color name="nitro_router_md_${role}">`);
    }
    expect(light).toContain('<item name="colorTertiaryContainer">@color/nitro_router_md_tertiary_container</item>');
    expect(light).toContain('<style name="Theme.NitroRouter.Material" parent="Theme.Material3.DayNight.NoActionBar">');
    expect(dark).not.toContain("<style");
    expect(light).toContain('<item name="materialTimePickerTheme">@style/ThemeOverlay.NitroRouter.TimePicker</item>');
    expect(light).toContain('<item name="colorTertiaryContainer">@color/nitro_router_md_secondary_container</item>');
    expect(light).toContain("Do not edit");
  });

  test("read the light and dark Android primaries from the theme source", () => {
    expect(parseThemeSeeds(theme("#2e7d32"))).toEqual({
      light: "#2E7D32",
      dark: "#2E7D32",
      dynamicColor: false,
    });
    expect(
      parseThemeSeeds(
        `defineTheme({ light: { primary: { android: "#5856D6" } }, dark: { primary: '#0B57D0' }, android: { dynamicColor: true } })`,
      ),
    ).toEqual({ light: "#5856D6", dark: "#0B57D0", dynamicColor: true });
    expect(parseThemeSeeds(`const c = { primary: { ios: "systemBlue", android: "primary" } }`)).toBeUndefined();
  });

  test("seed both schemes from the fallback seed when the Android primary is a system role", () => {
    expect(
      parseThemeSeeds(
        `const c = { primary: { ios: "systemBlue", android: "primary" } };\ndefineTheme({ light: c, dark: c, android: { dynamicColor: true, fallbackSeed: "#4f6f8f" } })`,
      ),
    ).toEqual({ light: "#4F6F8F", dark: "#4F6F8F", dynamicColor: true });
  });
});

describe("nitro-router setup, Material colours", () => {
  test("a wallpaper-palette theme with no hex seed takes Material's dynamic theme, so the system splash and window share the screens' surface", () => {
    writeFileSync(
      join(root, "src/theme.ts"),
      `const c = { primary: { ios: "systemBlue", android: "primary" }, background: "surface" };\ndefineTheme({ light: c, dark: c, android: { dynamicColor: true } })`,
    );
    runSetup(root, parseOptions({}));
    expect(existsSync(res("values/nitro_router_material.xml"))).toBe(false);
    for (const folder of ["values", "values-night"]) {
      expect(read(`${folder}/styles.xml`)).toContain(
        '<style name="NitroUITheme" parent="Theme.Material3.DynamicColors.DayNight.NoActionBar">',
      );
    }
    expect(doctorMaterial(root)).toEqual([]);
  });

  test("writes both schemes and reparents the app theme, keeping its own items", () => {
    runSetup(root, parseOptions({}));
    expect(read("values/nitro_router_material.xml")).toContain("<!-- Seed #2E7D32. -->");
    expect(read("values-night/nitro_router_material.xml")).toContain("nitro_router_md_primary");
    expect(read("values/styles.xml")).toContain('<style name="NitroUITheme" parent="Theme.NitroRouter.Material">');
    expect(read("values-night/styles.xml")).toContain('<item name="android:windowLightStatusBar">false</item>');
    expect(doctorMaterial(root)).toEqual([]);
  });

  test("both schemes take the light primary as their seed, as native controls do at runtime", () => {
    writeFileSync(
      join(root, "src/theme.ts"),
      `defineTheme({ light: { primary: { android: "#2E7D32" } }, dark: { primary: { android: "#E65100" } } })`,
    );
    runSetup(root, parseOptions({}));
    expect(read("values/nitro_router_material.xml")).toContain("<!-- Seed #2E7D32. -->");
    expect(read("values-night/nitro_router_material.xml")).toContain("<!-- Seed #2E7D32. -->");
    expect(read("values-night/nitro_router_material.xml")).toBe(colorsXml("#2E7D32", true));
  });

  test("rerunning writes nothing", () => {
    runSetup(root, parseOptions({}));
    expect(applySplash(planMaterial(root).outputs)).toEqual([]);
    expect(runSetup(root, parseOptions({})).written.filter((path) => path.includes("/res/"))).toEqual([]);
  });

  test("a changed primary makes doctor report the files, and setup regenerates them", () => {
    runSetup(root, parseOptions({}));
    writeFileSync(join(root, "src/theme.ts"), theme("#E65100"));
    expect(doctorMaterial(root)).toEqual([
      expect.stringContaining("values/nitro_router_material.xml is stale"),
      expect.stringContaining("values-night/nitro_router_material.xml is stale"),
    ]);
    expect(runSetup(root, parseOptions({})).written).toEqual(
      expect.arrayContaining([res("values/nitro_router_material.xml"), res("values-night/nitro_router_material.xml")]),
    );
    expect(read("values/nitro_router_material.xml")).toContain("<!-- Seed #E65100. -->");
    expect(doctorMaterial(root)).toEqual([]);
  });

  test("reports a hand-set colour role instead of overwriting it", () => {
    writeFileSync(
      res("values/styles.xml"),
      styles(true).replace("</style>", '  <item name="colorPrimary">#FF0000</item>\n  </style>'),
    );
    const { notes } = runSetup(root, parseOptions({}));
    expect(read("values/styles.xml")).toContain('<item name="colorPrimary">#FF0000</item>');
    expect(notes).toEqual(expect.arrayContaining([expect.stringContaining("sets colorPrimary by hand")]));
  });

  test("reads the theme from a custom srcDirectory and themeEntry, through setup and doctor", () => {
    rmSync(join(root, "src/theme.ts"));
    mkdirSync(join(root, "app/styles"), { recursive: true });
    writeFileSync(join(root, "app/styles/colors.ts"), theme("#E65100"));
    const options = parseOptions({ srcDirectory: "app", themeEntry: "styles/colors.ts" });
    expect(doctorMaterial(root, options)).toEqual(
      expect.arrayContaining([expect.stringContaining("values/nitro_router_material.xml is stale")]),
    );
    runSetup(root, options);
    expect(read("values/nitro_router_material.xml")).toContain("<!-- Seed #E65100. -->");
    expect(doctorMaterial(root, options)).toEqual([]);
  });

  test("themeEntry false generates nothing", () => {
    const options = parseOptions({ themeEntry: false });
    expect(planMaterial(root, options).outputs).toEqual([]);
    runSetup(root, options);
    expect(existsSync(res("values/nitro_router_material.xml"))).toBe(false);
  });

  test("writes nothing for a theme whose Android primary is a system role", () => {
    writeFileSync(join(root, "src/theme.ts"), theme("primary"));
    expect(planMaterial(root).outputs).toEqual([]);
  });

  test("writes the fallback seed's schemes for a system-role primary, so Android before 12 gets the app's palette", () => {
    writeFileSync(
      join(root, "src/theme.ts"),
      theme("primary").replace(
        "dark: colors });",
        'dark: colors, android: { dynamicColor: true, fallbackSeed: "#4f6f8f" } });',
      ),
    );
    const paths = planMaterial(root).outputs.map((output) => output.path);
    expect(paths).toContain(res("values-night/nitro_router_material.xml"));
  });
});

describe("nitro-router setup, the app theme's parent with the wallpaper palette", () => {
  const systemRoles = (android: string) =>
    `const c = { primary: { ios: "systemBlue", android: "primary" }, background: "surface" };\ndefineTheme({ light: c, dark: c, android: ${android} })`;
  const parentOf = (folder: string) =>
    read(`${folder}/styles.xml`).match(/<style name="NitroUITheme" parent="([^"]*)"/)?.[1];
  const custom = (parent: string) => {
    for (const folder of ["values", "values-night"])
      writeFileSync(
        res(`${folder}/styles.xml`),
        styles(folder === "values").replace("Theme.Material3.DayNight.NoActionBar", parent),
      );
  };

  test("a commented-out dynamicColor: true leaves the theme alone", () => {
    writeFileSync(join(root, "src/theme.ts"), systemRoles("{ // dynamicColor: true\n }"));
    expect(planMaterial(root).outputs).toEqual([]);
  });

  test("a block comment naming dynamicColor: true leaves the theme alone", () => {
    writeFileSync(join(root, "src/theme.ts"), systemRoles("{ /* dynamicColor: true */ dynamicColor: false }"));
    expect(planMaterial(root).outputs).toEqual([]);
  });

  test("dynamicColor: false leaves the theme alone", () => {
    writeFileSync(join(root, "src/theme.ts"), systemRoles("{ dynamicColor: false }"));
    expect(planMaterial(root).outputs).toEqual([]);
  });

  test("a parent the app chose itself is kept with dynamicColor: true", () => {
    custom("Theme.MyApp.Base");
    writeFileSync(join(root, "src/theme.ts"), systemRoles("{ dynamicColor: true }"));
    runSetup(root, parseOptions({}));
    expect(parentOf("values")).toBe("Theme.MyApp.Base");
    expect(parentOf("values-night")).toBe("Theme.MyApp.Base");
  });

  test("a parent the app chose itself is kept with a hex seed, and setup says so", () => {
    custom("Theme.MyApp.Base");
    const { notes } = runSetup(root, parseOptions({}));
    expect(parentOf("values")).toBe("Theme.MyApp.Base");
    expect(notes).toEqual(expect.arrayContaining([expect.stringContaining("Theme.MyApp.Base")]));
  });

  test("rerunning with dynamicColor: true writes nothing", () => {
    writeFileSync(join(root, "src/theme.ts"), systemRoles("{ dynamicColor: true }"));
    runSetup(root, parseOptions({}));
    expect(parentOf("values")).toBe("Theme.Material3.DynamicColors.DayNight.NoActionBar");
    expect(applySplash(planMaterial(root).outputs)).toEqual([]);
  });

  test("adding a hex seed later puts the generated Material theme back as the parent", () => {
    writeFileSync(join(root, "src/theme.ts"), systemRoles("{ dynamicColor: true }"));
    runSetup(root, parseOptions({}));
    writeFileSync(join(root, "src/theme.ts"), theme("#2E7D32"));
    runSetup(root, parseOptions({}));
    expect(parentOf("values")).toBe("Theme.NitroRouter.Material");
    expect(parentOf("values-night")).toBe("Theme.NitroRouter.Material");
  });
});

describe("the theme plugin, Material colours", () => {
  type Hooks = {
    buildStart(this: unknown): void;
    watchChange(this: unknown, id: string, change: { event: string }): void;
  };
  const context = { addWatchFile: () => {} };

  test("an Android build regenerates the colours from the theme before resources compile", () => {
    const plugin = themePlugin(root, "android", parseOptions({})) as unknown as Hooks;
    plugin.buildStart.call(context);
    expect(read("values/nitro_router_material.xml")).toContain("<!-- Seed #2E7D32. -->");
    expect(read("values/styles.xml")).toContain('parent="Theme.NitroRouter.Material"');
  });

  test("editing the theme regenerates the colours, and a theme that did not change writes nothing", () => {
    const plugin = themePlugin(root, "android", parseOptions({})) as unknown as Hooks;
    plugin.buildStart.call(context);
    const before = read("values-night/nitro_router_material.xml");
    plugin.watchChange.call(context, join(root, "src/other.ts"), { event: "update" });
    expect(read("values-night/nitro_router_material.xml")).toBe(before);
    writeFileSync(join(root, "src/theme.ts"), theme("#E65100"));
    plugin.watchChange.call(context, join(root, "src/theme.ts"), { event: "update" });
    expect(read("values/nitro_router_material.xml")).toContain("<!-- Seed #E65100. -->");
    expect(doctorMaterial(root)).toEqual([]);
  });

  test("an iOS build leaves the Android resources alone", () => {
    const plugin = themePlugin(root, "ios", parseOptions({})) as unknown as Hooks;
    plugin.buildStart?.call(context);
    expect(existsSync(res("values/nitro_router_material.xml"))).toBe(false);
  });
});

describe("nitro-router setup, the app theme's opening tag", () => {
  const write = (tag: string) => {
    for (const folder of ["values", "values-night"])
      writeFileSync(
        res(`${folder}/styles.xml`),
        `<resources>\n  ${tag}\n    <item name="android:windowLightStatusBar">true</item>\n  </style>\n</resources>\n`,
      );
  };
  const parents = (folder: string) => [...read(`${folder}/styles.xml`).matchAll(/\bparent\s*=/g)].length;

  test("a single-quoted parent the app chose is kept, with no second parent", () => {
    write(`<style name="NitroUITheme" parent='Theme.MyApp.Base'>`);
    const { notes } = runSetup(root, parseOptions({}));
    expect(read("values/styles.xml")).toContain(`parent='Theme.MyApp.Base'`);
    expect(parents("values")).toBe(1);
    expect(notes).toEqual(expect.arrayContaining([expect.stringContaining("Theme.MyApp.Base")]));
  });

  test("a single-quoted stock parent is replaced in place", () => {
    write(`<style name='NitroUITheme' parent='Theme.Material3.DayNight.NoActionBar'>`);
    runSetup(root, parseOptions({}));
    expect(read("values/styles.xml")).toContain(`<style name='NitroUITheme' parent='Theme.NitroRouter.Material'>`);
    expect(parents("values")).toBe(1);
  });

  test("an attribute between the name and the parent is kept, and the parent read past it", () => {
    write(`<style name="NitroUITheme" tools:ignore="NewApi" parent="Theme.MyApp.Base">`);
    runSetup(root, parseOptions({}));
    expect(read("values/styles.xml")).toContain(
      `<style name="NitroUITheme" tools:ignore="NewApi" parent="Theme.MyApp.Base">`,
    );
    write(`<style tools:ignore="NewApi" name="NitroUITheme" parent="Theme.Material3.DayNight.NoActionBar">`);
    runSetup(root, parseOptions({}));
    expect(read("values/styles.xml")).toContain(
      `<style tools:ignore="NewApi" name="NitroUITheme" parent="Theme.NitroRouter.Material">`,
    );
    expect(parents("values")).toBe(1);
  });

  test("a multi-line tag is read across its lines", () => {
    write(`<style\n      name="NitroUITheme"\n      parent="Theme.Material3.DayNight.NoActionBar"\n      >`);
    runSetup(root, parseOptions({}));
    expect(read("values/styles.xml")).toContain(
      `<style\n      name="NitroUITheme"\n      parent="Theme.NitroRouter.Material"\n      >`,
    );
    expect(parents("values")).toBe(1);
    expect(doctorMaterial(root)).toEqual([]);
  });

  test("a commented-out example of the theme is ignored, and the real tag gets the parent", () => {
    const example = `<!-- <style name="NitroUITheme" parent="Theme.Material3.DayNight.NoActionBar"> -->`;
    write(`${example}\n  <style name="NitroUITheme" parent="Theme.Material3.DayNight.NoActionBar">`);
    runSetup(root, parseOptions({}));
    const styles = read("values/styles.xml");
    expect(styles).toContain(example);
    expect(styles).toContain(`\n  <style name="NitroUITheme" parent="Theme.NitroRouter.Material">`);
  });

  test("a tag with no parent gets one after its attributes", () => {
    write(`<style name="NitroUITheme" tools:ignore="NewApi">`);
    runSetup(root, parseOptions({}));
    expect(read("values/styles.xml")).toContain(
      `<style name="NitroUITheme" tools:ignore="NewApi" parent="Theme.NitroRouter.Material">`,
    );
  });

  test("a tag setup cannot parse is left alone, and setup says so", () => {
    const tag = `<style name="NitroUITheme" parent="Theme.Material3.DayNight.NoActionBar" parent='Theme.MyApp.Base'>`;
    write(tag);
    const before = read("values/styles.xml");
    const { notes } = runSetup(root, parseOptions({}));
    expect(read("values/styles.xml")).toBe(before);
    expect(notes).toEqual(expect.arrayContaining([expect.stringContaining("could not read")]));
    write(`<style name="NitroUITheme" parent="Theme.Material3.DayNight.NoActionBar>`);
    const broken = read("values/styles.xml");
    runSetup(root, parseOptions({}));
    expect(read("values/styles.xml")).toBe(broken);
  });
});
