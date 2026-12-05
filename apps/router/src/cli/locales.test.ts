import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { parseOptions } from "../plugin/options";
import { runSetup } from "./setup";
import { readPluginEntry } from "./splash";

const fixture = join(import.meta.dirname, "__fixtures__/template");
const MANIFEST = "android/app/src/main/AndroidManifest.xml";
const LOCALES = "android/app/src/main/res/xml/locales_config.xml";
const PLIST = "ios/App/Info.plist";
let root: string;
const read = (path: string) => readFileSync(join(root, path), "utf8");
const setup = () => runSetup(root, parseOptions(readPluginEntry(root)));

function withI18n(locales: string[]) {
  const app = JSON.parse(read("app.json"));
  app.bundler.plugins.push(["nitro-router/plugin/i18n", { locales }]);
  writeFileSync(join(root, "app.json"), JSON.stringify(app));
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "nitro-router-locales-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("nitro-router setup: locales", () => {
  test("writes locales_config.xml, the manifest attributes and CFBundleLocalizations, idempotently", () => {
    withI18n(["en", "es", "pt-BR"]);
    setup();
    expect(read(LOCALES)).toBe(`<?xml version="1.0" encoding="utf-8"?>
<!-- Generated from app.json by \`nitro-router setup\`. -->
<locale-config xmlns:android="http://schemas.android.com/apk/res/android">
  <locale android:name="en" />
  <locale android:name="es" />
  <locale android:name="pt-BR" />
</locale-config>
`);
    const manifest = read(MANIFEST);
    expect(manifest).toMatch(/<application [^>]*android:localeConfig="@xml\/locales_config"/);
    // The activity handles the change itself, so setLocale keeps the app running rather than recreating it.
    expect(manifest).toMatch(/<activity [^>]*android:configChanges="locale\|layoutDirection"/);
    const plist = read(PLIST);
    expect(plist).toMatch(
      /<key>CFBundleLocalizations<\/key>\s*<array>\s*<string>en<\/string>\s*<string>es<\/string>\s*<string>pt-BR<\/string>\s*<\/array>/,
    );
    expect(setup().written).not.toContain(join(root, LOCALES));
    expect(read(MANIFEST)).toBe(manifest);
    expect(read(PLIST)).toBe(plist);
  });

  test("keeps configChanges the activity already declares", () => {
    withI18n(["en", "es"]);
    writeFileSync(
      join(root, MANIFEST),
      read(MANIFEST).replace(
        'android:name=".MainActivity"',
        'android:name=".MainActivity" android:configChanges="orientation|locale"',
      ),
    );
    setup();
    expect(read(MANIFEST)).toContain('android:configChanges="orientation|locale|layoutDirection"');
  });

  test("writes nothing for locales without the i18n plugin", () => {
    const manifest = read(MANIFEST);
    setup();
    expect(existsSync(join(root, LOCALES))).toBe(false);
    expect(read(MANIFEST)).not.toContain("localeConfig");
    expect(read(MANIFEST).includes("configChanges")).toBe(manifest.includes("configChanges"));
    expect(read(PLIST)).not.toContain("CFBundleLocalizations");
  });
});
