import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { parseOptions } from "../plugin/options";
import { runSetup } from "./setup";
import { readPluginEntry } from "./splash";

const fixture = join(import.meta.dirname, "__fixtures__/template");
let root: string;
const path = () => join(root, "android/app/src/main/AndroidManifest.xml");
const manifest = () => readFileSync(path(), "utf8");
const setup = () => runSetup(root, parseOptions(readPluginEntry(root))).written;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "nitro-router-capture-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("nitro-router setup: screen capture detection", () => {
  // The router's Android sources are compiled into the app, so its library manifest is never
  // merged: the capture callbacks only fire when the app's own manifest asks for them.
  test("adds both capture permissions before the application, and a second run changes nothing", () => {
    setup();
    for (const permission of ["DETECT_SCREEN_CAPTURE", "DETECT_SCREEN_RECORDING"]) {
      expect(manifest()).toContain(`<uses-permission android:name="android.permission.${permission}" />`);
      expect(manifest().indexOf(permission)).toBeLessThan(manifest().indexOf("<application"));
      expect(manifest().match(new RegExp(permission, "g"))).toHaveLength(1);
    }
    expect(setup()).toEqual([]);
  });

  test("adds only the one an app does not declare already", () => {
    writeFileSync(
      path(),
      manifest().replace(
        /(<manifest\b[^>]*>\n)/,
        '$1  <uses-permission android:name="android.permission.DETECT_SCREEN_CAPTURE" />\n',
      ),
    );
    setup();
    expect(manifest().match(/DETECT_SCREEN_CAPTURE/g)).toHaveLength(1);
    expect(manifest().match(/DETECT_SCREEN_RECORDING/g)).toHaveLength(1);
  });
});
