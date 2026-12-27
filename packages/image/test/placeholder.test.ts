import { rgbaToThumbHash } from "thumbhash";
import { describe, expect, it } from "vite-plus/test";
import { ImageFactory } from "nitro-ui-renderer/hybrids";
import { base64ToBytes, decodePlaceholder, placeholderImage } from "../src/placeholder";

/** The raw pixel calls the stub renderer recorded (a field only the unit-test stub has). */
const stubFactory = ImageFactory as unknown as {
  rawCalls: { width: number; height: number; pixelFormat: string; buffer: ArrayBuffer }[];
};

const toBase64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

describe("placeholders", () => {
  it("decodes a blurhash to opaque RGBA at the asked size", () => {
    const pixels = decodePlaceholder({ blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj", width: 16, height: 8 });
    expect(pixels.width).toBe(16);
    expect(pixels.height).toBe(8);
    expect(pixels.rgba.length).toBe(16 * 8 * 4);
    for (let i = 3; i < pixels.rgba.length; i += 4) expect(pixels.rgba[i]).toBe(255);
  });

  it("refuses a malformed blurhash", () => {
    expect(() => decodePlaceholder({ blurhash: "nope" })).toThrow(TypeError);
  });

  it("decodes a thumbhash at its own aspect ratio and premultiplies alpha", () => {
    // A 4x2 image: left half opaque red, right half half-transparent white.
    const rgba = new Uint8Array(4 * 2 * 4);
    for (let y = 0; y < 2; y++)
      for (let x = 0; x < 4; x++) {
        const i = (y * 4 + x) * 4;
        rgba.set(x < 2 ? [255, 0, 0, 255] : [255, 255, 255, 128], i);
      }
    const hash = toBase64(rgbaToThumbHash(4, 2, rgba));
    const pixels = decodePlaceholder({ thumbhash: hash });
    expect(pixels.width).toBeGreaterThan(pixels.height);
    for (let i = 0; i < pixels.rgba.length; i += 4) {
      const alpha = pixels.rgba[i + 3]!;
      expect(pixels.rgba[i]!).toBeLessThanOrEqual(alpha);
      expect(pixels.rgba[i + 1]!).toBeLessThanOrEqual(alpha);
      expect(pixels.rgba[i + 2]!).toBeLessThanOrEqual(alpha);
    }
  });

  it("reads standard and URL-safe base64 without atob", () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255]);
    const standard = toBase64(bytes);
    const urlSafe = standard.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect([...base64ToBytes(standard)]).toEqual([...bytes]);
    expect([...base64ToBytes(urlSafe)]).toEqual([...bytes]);
    expect(() => base64ToBytes("not*base64")).toThrow(TypeError);
  });

  it("hands RGBA pixels to Nitro UI once per hash", async () => {
    const before = stubFactory.rawCalls.length;
    const first = await placeholderImage({ blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj" });
    const second = await placeholderImage({ blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj" });
    expect(second).toBe(first);
    expect(stubFactory.rawCalls.length - before).toBe(1);
    const call = stubFactory.rawCalls.at(-1)!;
    expect(call).toMatchObject({ width: 32, height: 32, pixelFormat: "RGBA" });
    expect(call.buffer.byteLength).toBe(32 * 32 * 4);
  });
});

it.each(["", "AA==", "AAAA"])("rejects malformed thumbhash %j synchronously", (thumbhash) => {
  const before = stubFactory.rawCalls.length;
  expect(() => decodePlaceholder({ thumbhash })).toThrow(TypeError);
  expect(() => placeholderImage({ thumbhash })).toThrow(TypeError);
  expect(stubFactory.rawCalls).toHaveLength(before);
});

it.each([
  [4, 4],
  [2, 4],
  [4, 2],
])("accepts valid thumbhash dimensions %j", (width, height) => {
  const hash = rgbaToThumbHash(width, height, new Uint8Array(width * height * 4).fill(255));
  const pixels = decodePlaceholder({ thumbhash: toBase64(hash) });
  expect(Math.sign(pixels.width - pixels.height)).toBe(Math.sign(width - height));
  expect(pixels.rgba.length).toBe(pixels.width * pixels.height * 4);
});
