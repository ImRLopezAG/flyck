import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { applySplash } from "flyck/cli-kit";
import { setup } from "./index";
import { doctorShare, planShare, SHARE_PATHS, withShareProvider } from "./share";

const fixture = join(import.meta.dirname, "__fixtures__/template");
const MANIFEST = "android/app/src/main/AndroidManifest.xml";
const PATHS = "android/app/src/main/res/xml/flyck_share_paths.xml";
let root: string;
const read = (path: string) => readFileSync(join(root, path), "utf8");

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-share-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("flyck setup: sharing files", () => {
  test("declares a private provider limited to the app's own folders, idempotently", () => {
    applySplash(root, planShare(root).outputs);
    const first = read(MANIFEST);
    expect(first).toContain('android:name="com.margelo.nitro.flyck_share.FlyckShareProvider"');
    expect(first).toContain('android:authorities="${applicationId}.flyck.share"');
    expect(first).toContain('android:exported="false"');
    expect(first).toContain('android:grantUriPermissions="true"');
    expect(first.indexOf("<provider")).toBeLessThan(first.indexOf("</application>"));
    expect(read(PATHS)).toBe(SHARE_PATHS);
    // No `root-path`, which would let any file on the device be shared.
    expect(read(PATHS)).not.toContain("root-path");
    expect(applySplash(root, planShare(root).outputs)).toEqual([]);
    expect(read(MANIFEST)).toBe(first);
  });

  test("keeps the rest of the manifest and replaces its own block where it stands", () => {
    const original = read(MANIFEST);
    const once = withShareProvider(original);
    expect(once.replace(/ *<!-- flyck share: generated[\s\S]*?share: end -->\n/, "")).toBe(original);
    const edited = once.replace('android:exported="false"', 'android:exported="true"');
    expect(withShareProvider(edited)).toBe(once);
  });

  test("setup writes it and doctor reports what drifted", () => {
    const written = setup.flatMap((step) => step.run(root, {} as never).written);
    expect(written.map((path) => path.slice(root.length + 1))).toContain(PATHS);
    expect(doctorShare(root)).toEqual([]);
    writeFileSync(join(root, PATHS), "<paths />\n");
    writeFileSync(join(root, MANIFEST), read(MANIFEST).replace(/<provider[\s\S]*?<\/provider>/, ""));
    expect(doctorShare(root)).toEqual([
      "android: the manifest lacks the share file provider.",
      "android: flyck_share_paths.xml is missing or changed.",
    ]);
  });
});

describe("flyck setup: receiving shares", () => {
  const withReceive = (options: unknown) => {
    const app = JSON.parse(read("app.json")) as { bundler: { plugins: unknown[] } };
    app.bundler.plugins.push(["@flyck/share/plugin", options]);
    writeFileSync(join(root, "app.json"), JSON.stringify(app, null, 2));
  };

  test("adds SEND and SEND_MULTIPLE filters for the listed types to the launcher activity, idempotently", () => {
    withReceive({ receive: { mimeTypes: ["text/plain", "image/*"] } });
    applySplash(root, planShare(root).outputs);
    const first = read(MANIFEST);
    const activity = first.slice(first.indexOf("<activity"), first.indexOf("</activity>"));
    expect(activity).toContain('<action android:name="android.intent.action.SEND" />');
    expect(activity).toContain('<action android:name="android.intent.action.SEND_MULTIPLE" />');
    expect(activity.match(/android:mimeType="image\/\*"/g)).toHaveLength(2);
    expect(activity.match(/android:mimeType="text\/plain"/g)).toHaveLength(2);
    applySplash(root, planShare(root).outputs);
    expect(read(MANIFEST)).toBe(first);
    expect(doctorShare(root)).toEqual([]);
  });

  test("removes the filters when the option goes away", () => {
    withReceive({ receive: { mimeTypes: ["image/*"] } });
    applySplash(root, planShare(root).outputs);
    const app = JSON.parse(read("app.json")) as { bundler: { plugins: unknown[] } };
    app.bundler.plugins.pop();
    writeFileSync(join(root, "app.json"), JSON.stringify(app, null, 2));
    applySplash(root, planShare(root).outputs);
    expect(read(MANIFEST)).not.toContain("android.intent.action.SEND");
  });

  test("refuses a type that is not a MIME type", () => {
    withReceive({ receive: { mimeTypes: ["images"] } });
    expect(() => planShare(root)).toThrow('"images" is not a MIME type');
  });
});
