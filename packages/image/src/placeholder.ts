import { decode as decodeBlurhash, isBlurhashValid } from "blurhash";
import { thumbHashToRGBA } from "thumbhash";
import { ImageFactory, type Image as NativeImage } from "nitro-ui-renderer/hybrids";

/**
 * A placeholder shown while the image loads, and kept when it fails:
 * - an image source (a URL or `file://` URL), loaded through the cache like the image;
 * - `{ blurhash }`, a BlurHash string, drawn at `width` by `height` pixels (32 by 32 by default);
 * - `{ thumbhash }`, a ThumbHash as base64, which carries its own aspect ratio and alpha.
 */
export type HashPlaceholder = { blurhash: string; width?: number; height?: number } | { thumbhash: string };

/** RGBA pixels, premultiplied, as Nitro UI's raw pixel images take them. */
export interface Pixels {
  width: number;
  height: number;
  rgba: Uint8Array;
}

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Base64 to bytes: Hermes has no atob. Accepts the URL-safe alphabet and missing padding. */
export function base64ToBytes(text: string): Uint8Array {
  const clean = text.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  const bytes = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let bits = 0;
  let value = 0;
  let index = 0;
  for (const char of clean) {
    const digit = BASE64.indexOf(char);
    if (digit < 0) throw new TypeError(`flyck: ${JSON.stringify(text)} is not base64.`);
    value = (value << 6) | digit;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[index++] = (value >> bits) & 0xff;
    }
  }
  return bytes;
}

/** Multiplies each colour by its alpha, in place. */
function premultiply(rgba: Uint8Array) {
  for (let i = 0; i < rgba.length; i += 4) {
    const alpha = rgba[i + 3]!;
    if (alpha === 255) continue;
    rgba[i] = Math.round((rgba[i]! * alpha) / 255);
    rgba[i + 1] = Math.round((rgba[i + 1]! * alpha) / 255);
    rgba[i + 2] = Math.round((rgba[i + 2]! * alpha) / 255);
  }
}

/** The pixels of a hash placeholder. Throws a TypeError for a malformed hash. */
export function decodePlaceholder(placeholder: HashPlaceholder): Pixels {
  if ("blurhash" in placeholder) {
    const { blurhash, width = 32, height = 32 } = placeholder;
    const valid = isBlurhashValid(blurhash);
    if (!valid.result) throw new TypeError(`flyck: invalid blurhash ${JSON.stringify(blurhash)}: ${valid.errorReason}`);
    // BlurHash pixels are opaque, so they need no premultiplying.
    return { width, height, rgba: new Uint8Array(decodeBlurhash(blurhash, width, height).buffer) };
  }
  const decoded = thumbHashToRGBA(base64ToBytes(placeholder.thumbhash));
  const rgba = new Uint8Array(decoded.rgba);
  premultiply(rgba);
  return { width: decoded.w, height: decoded.h, rgba };
}

const decoded = new Map<string, Promise<NativeImage>>();
const MAX_DECODED = 200;

/** The placeholder as a native image, decoded once per hash and kept for the next view that shows it. */
export function placeholderImage(placeholder: HashPlaceholder): Promise<NativeImage> {
  const id =
    "blurhash" in placeholder
      ? `b:${placeholder.blurhash}:${placeholder.width ?? 32}x${placeholder.height ?? 32}`
      : `t:${placeholder.thumbhash}`;
  const found = decoded.get(id);
  if (found !== undefined) return found;
  const pixels = decodePlaceholder(placeholder);
  const image = ImageFactory.loadFromRawPixelDataAsync({
    buffer: pixels.rgba.buffer.slice(
      pixels.rgba.byteOffset,
      pixels.rgba.byteOffset + pixels.rgba.byteLength,
    ) as ArrayBuffer,
    width: pixels.width,
    height: pixels.height,
    pixelFormat: "RGBA",
  });
  if (decoded.size >= MAX_DECODED) decoded.delete(decoded.keys().next().value as string);
  decoded.set(id, image);
  image.catch(() => decoded.delete(id));
  return image;
}
