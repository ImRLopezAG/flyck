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
