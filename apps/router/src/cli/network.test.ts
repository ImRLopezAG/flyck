import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { parseOptions } from "../plugin/options";
import { runSetup } from "./setup";
import { readPluginEntry } from "./splash";

const fixture = join(import.meta.dirname, "__fixtures__/template");
let root: string;
const manifest = () => readFileSync(join(root, "android/app/src/main/AndroidManifest.xml"), "utf8");
const setup = () => runSetup(root, parseOptions(readPluginEntry(root))).written;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "nitro-router-network-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("nitro-router setup: network state", () => {
  test("adds ACCESS_NETWORK_STATE before the application, and a second run changes nothing", () => {
    setup();
    expect(manifest()).toContain('<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />');
    expect(manifest().indexOf("ACCESS_NETWORK_STATE")).toBeLessThan(manifest().indexOf("<application"));
    expect(manifest().match(/ACCESS_NETWORK_STATE/g)).toHaveLength(1);
    expect(setup()).toEqual([]);
  });
});
