import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PNG } from "pngjs";
import { expect, test } from "vite-plus/test";
import { assertVisual } from "./native-visual";

// Unit-test inputs only. The device runner never reads these images.
function sample(width: number, height: number) {
  const image = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const color =
        x < width / 4 ? 0xff0000ff : x >= width * 0.75 ? 0x0000ffff : y < height / 2 ? 0xffffffff : 0x000000ff;
      image.data.writeUInt32BE(color, (y * width + x) * 4);
    }
  }
  return image;
}

test("accepts both portrait layouts and ignores system chrome", () => {
  const ios = sample(1206, 2622);
  ios.data.fill(0, 0, 1206 * 100);
  assertVisual("ios", PNG.sync.write(ios));
  assertVisual("android", PNG.sync.write(sample(1080, 2400)));
});

test("detects a misplaced edge and reports the first bad pixel", () => {
  const image = sample(1080, 2400);
  image.data.writeUInt32BE(0xffffffff, (800 * 1080 + 250) * 4);
  expect(() => assertVisual("android", PNG.sync.write(image))).toThrow(/250,800/);
});

test("rejects wrong dimensions, absent and broken PNGs", () => {
  expect(() => assertVisual("ios", PNG.sync.write(sample(1080, 2400)))).toThrow(/1206x2622/);
  expect(() => assertVisual("android", Buffer.alloc(0))).toThrow(/missing/i);
  expect(() => assertVisual("ios", Buffer.from("broken"))).toThrow();
});

test("uses the selected portrait baseline and never learns an unknown size or profile", () => {
  const max = PNG.sync.write(sample(1320, 2868));
  assertVisual("ios", max, "iphone-17-pro-max");
  assertVisual("android", PNG.sync.write(sample(1080, 2280)), "pixel_4");
  expect(() => assertVisual("ios", max, "iphone-17-pro")).toThrow(/1206x2622/);
  for (const name of ["unknown", "pixel_6", "constructor", "../escape", ""])
    expect(() => assertVisual("ios", max, name)).toThrow(/missing visual baseline/i);
});

test("saves the expected layout and highlights every mismatch, leaving masked pixels transparent", () => {
  const out = mkdtempSync(join(tmpdir(), "flyck-visual-"));
  try {
    const image = sample(1080, 2280);
    const offset = (800 * image.width + 250) * 4;
    image.data.fill(0, offset, offset + 8);
    expect(() => assertVisual("android", PNG.sync.write(image), "pixel_4", out)).toThrow(
      /pixel_4: 2 mismatched pixels, first \(250,800\)/,
    );
    const expected = PNG.sync.read(readFileSync(join(out, "expected.png")));
    const diff = PNG.sync.read(readFileSync(join(out, "diff.png")));
    expect(expected.data.readUInt32BE(offset)).toBe(0xff0000ff);
    expect(expected.data.readUInt32BE(0)).toBe(0);
    expect(diff.data.readUInt32BE(offset)).toBe(0xff00ffff);
    expect(diff.data.readUInt32BE(offset + 4)).toBe(0xff00ffff);
    expect(diff.data.readUInt32BE(offset + 8)).toBe(0);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
