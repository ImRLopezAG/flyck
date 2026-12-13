import { describe, expect, it } from "vite-plus/test";
import { parseUpdatesOptions } from "../plugin/options";
import { withUpdatesMetaData, withUpdatesPlist } from "./setup";

const MANIFEST = `<manifest>\n  <application>\n    <activity />\n  </application>\n</manifest>\n`;
const KEY = Buffer.alloc(32, 7).toString("base64");

describe("withUpdatesMetaData", () => {
  it("writes meta-data between markers and replaces it on the next run", () => {
    const once = withUpdatesMetaData(MANIFEST, { url: "https://u.example.com/{platform}/m.json", publicKey: KEY });
    expect(once).toContain('android:name="dev.flyck.updates.URL" android:value="https://u.example.com/android/m.json"');
    expect(once).toContain(`android:value="${KEY}"`);
    const twice = withUpdatesMetaData(once, { url: "https://u.example.com/x.json" });
    expect(twice.match(/flyck updates: begin/g)).toHaveLength(1);
    expect(twice).not.toContain("PUBLIC_KEY");
    expect(withUpdatesMetaData(twice, undefined)).toBe(MANIFEST);
  });
});

describe("withUpdatesPlist", () => {
  it("sets and removes the keys", () => {
    const plist = withUpdatesPlist({ Other: "x" }, { url: "https://u.example.com/{platform}", runtimeVersion: "3" });
    expect(plist).toEqual({
      Other: "x",
      FlyckUpdatesURL: "https://u.example.com/ios",
      FlyckUpdatesRuntimeVersion: "3",
    });
    expect(withUpdatesPlist(plist, undefined)).toEqual({ Other: "x" });
  });
});

describe("parseUpdatesOptions", () => {
  it("rejects bad keys, URLs and unknown options", () => {
    expect(() => parseUpdatesOptions({ publicKey: "abc" })).toThrow(/32-byte/);
    expect(() => parseUpdatesOptions({ url: "http://example.com/m.json" })).toThrow(/https/);
    expect(() => parseUpdatesOptions({ nope: 1 })).toThrow(/unknown option/);
    expect(parseUpdatesOptions({ url: "http://127.0.0.1:9/m.json", publicKey: KEY })).toEqual({
      url: "http://127.0.0.1:9/m.json",
      publicKey: KEY,
    });
  });
});

it("pins a string schema on both platforms even for numeric versions", () => {
  const options = parseUpdatesOptions({ schemaVersion: "2" });
  expect(withUpdatesMetaData(MANIFEST, options)).toContain(
    'android:name="dev.flyck.updates.SCHEMA_VERSION" android:value="schema-2"',
  );
  expect(withUpdatesPlist({}, options)).toEqual({ FlyckUpdatesSchemaVersion: "2" });
  expect(() => parseUpdatesOptions({ schemaVersion: "a/b" })).toThrow(/schemaVersion/);
});
