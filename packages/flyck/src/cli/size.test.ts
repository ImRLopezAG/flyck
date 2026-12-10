import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vite-plus/test";
import { classify, formatReport, groupEntries, parseGetSize, zipEntries } from "./size";

/** A minimal zip with stored or deflated entries, enough for the central directory reader. */
function zip(files: Record<string, string>, deflate = false) {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text);
    const body = deflate ? deflateRawSync(data) : data;
    const nameBytes = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(deflate ? 8 : 0, 10);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, body);
    centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + body.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

describe("classify", () => {
  it("names native libraries with their ABI, in an .apk and an .aab", () => {
    expect(classify("lib/arm64-v8a/libNitroUIRuntime.so")).toEqual({
      category: "native",
      label: "libNitroUIRuntime.so (arm64-v8a)",
    });
    expect(classify("base/lib/x86_64/libhermesvm.so").label).toBe("libhermesvm.so (x86_64)");
  });
  it("finds the Hermes bundle, Dex, resources and fonts", () => {
    expect(classify("assets/main.js").category).toBe("javascript");
    expect(classify("base/assets/index.android.bundle").category).toBe("javascript");
    expect(classify("base/dex/classes2.dex").category).toBe("dex");
    expect(classify("resources.arsc").category).toBe("resources");
    expect(classify("res/drawable/icon.png").category).toBe("images");
    expect(classify("assets/fonts/Inter.ttf").category).toBe("fonts");
  });
  it("splits iOS frameworks and keeps build metadata out of the shipped total", () => {
    expect(classify("Frameworks/hermes.framework/hermes").label).toBe("hermes.framework");
    expect(classify("Payload/App.app/main.jsbundle").category).toBe("javascript");
    expect(classify("Assets.car").label).toBe("Asset catalog");
    expect(classify("BUNDLE-METADATA/com.android.tools.build.debugsymbols/arm64-v8a/libA.so.sym").category).toBe(
      "metadata",
    );
  });
});

describe("zipEntries", () => {
  it("reads sizes from the central directory", () => {
    const entries = zipEntries(zip({ "assets/main.js": "x".repeat(400), "lib/arm64-v8a/libA.so": "y" }, true));
    expect(entries.map((entry) => entry.path)).toEqual(["assets/main.js", "lib/arm64-v8a/libA.so"]);
    expect(entries[0]!.bytes).toBe(400);
    expect(entries[0]!.compressed).toBeLessThan(400);
  });
  it("rejects a file that isn't a zip", () => {
    expect(() => zipEntries(Buffer.from("not a zip at all, just some text padding it out"))).toThrow(/not a zip/);
  });
});

describe("report", () => {
  it("groups entries, marks the app executable and leaves metadata out of the percentages", () => {
    const groups = groupEntries(
      [
        { path: "App", bytes: 300, compressed: 300 },
        { path: "main.jsbundle", bytes: 100, compressed: 100 },
        { path: "x.dSYM/Contents/DWARF/App", bytes: 9000, compressed: 9000 },
      ],
      "App",
    );
    expect(groups.find((group) => group.label === "App (app executable)")?.category).toBe("native");
    const text = formatReport({ artifact: "/r/App.app", kind: "app", bytes: 9400, groups }, "/r");
    expect(text).toContain("75.0%");
    expect(text).toContain("Build metadata (not shipped)");
  });
  it("parses bundletool get-size output", () => {
    expect(parseGetSize("ABI,MIN,MAX\narm64-v8a,100,120\nx86_64,200,230\n")).toEqual([
      { label: "download arm64-v8a", bytes: 120 },
      { label: "download x86_64", bytes: 230 },
    ]);
  });
});
