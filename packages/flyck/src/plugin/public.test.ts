import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rolldown } from "rolldown";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import flyck from "./index";
import {
  ensurePublicDirectory,
  missingPublicDirectory,
  publicAsset,
  publicIcon,
  publicPlugin,
  publicSplash,
  requirePublicDirectory,
} from "./public";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-public-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const withPublic = (...files: string[]) => {
  for (const file of files) {
    mkdirSync(join(root, "public", file, ".."), { recursive: true });
    writeFileSync(join(root, "public", file), "x");
  }
  mkdirSync(join(root, "public"), { recursive: true });
};

describe("the public/ folder", () => {
  test("a missing folder is an error that says to create it and what goes there", () => {
    expect(missingPublicDirectory(root)).toMatch(/has no public\/ folder/);
    expect(() => requirePublicDirectory(root)).toThrow(/Create it \(mkdir public, or run flyck setup\).*app icon/);
    writeFileSync(join(root, "public"), "not a folder");
    expect(() => requirePublicDirectory(root)).toThrow(/has no public\/ folder/);
  });

  test("the bundler plugin fails the build without it and watches it with it", async () => {
    const build = () =>
      rolldown({
        input: "entry",
        cwd: root,
        plugins: [publicPlugin(root), { name: "entry", resolveId: (id) => id, load: () => "" }],
      }).then((bundle) => bundle.generate({ format: "esm" }));
    await expect(build()).rejects.toThrow(/has no public\/ folder/);
    withPublic();
    await build();
    const watched: string[] = [];
    const buildStart = publicPlugin(root).buildStart as (this: unknown) => void;
    buildStart.call({ addWatchFile: (file: string) => watched.push(file) });
    expect(watched).toEqual([join(root, "public")]);
  });

  test("flyck/plugin lists the check first", () => {
    expect(flyck({ root }, {})[0]!.name).toBe("flyck:public");
  });

  test("ensurePublicDirectory creates it once, with a .gitkeep", () => {
    expect(ensurePublicDirectory(root)).toEqual([join(root, "public/.gitkeep")]);
    expect(existsSync(join(root, "public/.gitkeep"))).toBe(true);
    expect(ensurePublicDirectory(root)).toEqual([]);
  });
});

describe("asset paths", () => {
  test("resolve relative to public/", () => {
    withPublic("icon/icon.png", "logo.png");
    expect(publicAsset(root, "icon/icon.png", "x")).toBe(join(root, "public/icon/icon.png"));
    expect(publicAsset(root, "logo.png", "x")).toBe(join(root, "public/logo.png"));
  });

  test("legacy forms fail with the value to write instead", () => {
    withPublic("icon/icon.png");
    expect(() => publicAsset(root, "./assets/icon/icon.png", "icon.image")).toThrow(
      /icon\.image "\.\/assets\/icon\/icon\.png" starts with \.\/.*Write "icon\/icon\.png"/,
    );
    expect(() => publicAsset(root, "public/icon/icon.png", "icon.image")).toThrow(
      /names the public\/ folder.*Write "icon\/icon\.png"/,
    );
    expect(() => publicAsset(root, join(root, "public/icon/icon.png"), "icon.image")).toThrow(/is absolute/);
  });

  test("a file left outside public/ names where it is and where it goes", () => {
    withPublic();
    mkdirSync(join(root, "assets"));
    writeFileSync(join(root, "assets/logo.png"), "x");
    expect(() => publicAsset(root, "assets/logo.png", "splash.image")).toThrow(
      /does not exist in public\/.*It is at assets\/logo\.png, outside public\/: move it to public\/assets\/logo\.png/,
    );
    expect(() => publicAsset(root, "missing.png", "splash.image")).toThrow(/does not exist in public\//);
  });

  test("paths escaping public/ are rejected, by .. or by a symlink", () => {
    withPublic();
    writeFileSync(join(root, "secret.png"), "x");
    expect(() => publicAsset(root, "../secret.png", "x")).toThrow(/outside the public\/ folder/);
    expect(() => publicAsset(root, "icon/../../secret.png", "x")).toThrow(/outside the public\/ folder/);
    expect(() => publicAsset(root, ".", "x")).toThrow(/outside the public\/ folder/);
    symlinkSync(join(root, "secret.png"), join(root, "public/linked.png"));
    expect(() => publicAsset(root, "linked.png", "x")).toThrow(/links outside the public\/ folder/);
  });

  test("icon and splash options resolve every asset key and leave colours alone", () => {
    withPublic("i.png", "d.png", "t.png", "f.png", "m.png", "s.png", "sd.png", "v.mp4");
    const at = (file: string) => join(root, "public", file);
    expect(
      publicIcon(root, {
        image: "i.png",
        ios: { dark: "d.png", tinted: "t.png" },
        android: { foreground: "f.png", background: "#ffffff", monochrome: "m.png" },
      }),
    ).toEqual({
      image: at("i.png"),
      ios: { dark: at("d.png"), tinted: at("t.png") },
      android: { foreground: at("f.png"), background: "#ffffff", monochrome: at("m.png") },
    });
    expect(publicIcon(root, { image: "i.png", android: { background: "f.png" } })?.android?.background).toBe(
      at("f.png"),
    );
    expect(
      publicSplash(root, {
        backgroundColor: "#000000",
        image: "s.png",
        dark: { image: "sd.png" },
        intro: { video: "v.mp4", maxDurationMs: 1 },
      }),
    ).toEqual({
      backgroundColor: "#000000",
      image: at("s.png"),
      dark: { image: at("sd.png") },
      intro: { video: at("v.mp4"), maxDurationMs: 1 },
    });
    expect(publicSplash(root, undefined)).toBeUndefined();
    expect(() => publicIcon(root, { image: "./i.png" })).toThrow(/flyck\/plugin option "icon"\.image/);
  });
});
