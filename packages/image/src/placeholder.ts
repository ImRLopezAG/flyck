import { decode as decodeBlurhash, isBlurhashValid } from "blurhash";
import { thumbHashToRGBA } from "thumbhash";
import { ImageFactory, type Image as NativeImage } from "nitro-ui-renderer/hybrids";
import { connectPressure, defer, onPressure, pressure } from "./scheduler";

/**
 * A placeholder shown while the image loads, and kept when it fails:
 * - an image source (a URL or `file://` URL), loaded through the cache like the image;
 * - `{ blurhash }`, a BlurHash string, drawn at `width` by `height` pixels (32 by 32 by default,
 *   at most 64 on a side: a BlurHash holds no more detail, and the view scales it up anyway);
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

/** Largest side a BlurHash decodes at. */
export const MAX_BLURHASH_SIDE = 64;

/** The BlurHash's decode size: the asked size, scaled down to fit 64 x 64 keeping its aspect ratio. */
export function blurhashSize(width = 32, height = 32, limit = MAX_BLURHASH_SIDE): { width: number; height: number } {
  if (!(Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0)) width = height = 32;
  const factor = Math.min(1, limit / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * factor)), height: Math.max(1, Math.round(height * factor)) };
}

function thumbhashBytes(text: string): Uint8Array {
  const bytes = base64ToBytes(text);
  const invalid = () => {
    throw new TypeError("flyck: invalid thumbhash.");
  };
  if (bytes.length < 5) invalid();
  const alpha = (bytes[2]! & 0x80) !== 0;
  const landscape = (bytes[4]! & 0x80) !== 0;
  const minor = bytes[3]! & 7;
  if (minor === 0 || minor > (alpha ? 5 : 7)) invalid();
  const lx = Math.max(3, landscape ? (alpha ? 5 : 7) : minor);
  const ly = Math.max(3, landscape ? minor : alpha ? 5 : 7);
  const coefficients = (nx: number, ny: number) => {
    let count = 0;
    for (let y = 0; y < ny; y++) for (let x = y ? 0 : 1; x * ny < nx * (ny - y); x++) count++;
    return count;
  };
  const ac = coefficients(lx, ly) + 2 * coefficients(3, 3) + (alpha ? coefficients(5, 5) : 0);
  if (bytes.length !== (alpha ? 6 : 5) + Math.ceil(ac / 2)) invalid();
  return bytes;
}

function validate(placeholder: HashPlaceholder) {
  if ("blurhash" in placeholder) {
    const valid = isBlurhashValid(placeholder.blurhash);
    if (!valid.result)
      throw new TypeError(`flyck: invalid blurhash ${JSON.stringify(placeholder.blurhash)}: ${valid.errorReason}`);
  } else thumbhashBytes(placeholder.thumbhash);
}

/** The pixels of a hash placeholder. Throws a TypeError for a malformed hash. */
export function decodePlaceholder(placeholder: HashPlaceholder): Pixels {
  if ("blurhash" in placeholder) {
    const { blurhash } = placeholder;
    const { width, height } = blurhashSize(placeholder.width, placeholder.height);
    validate(placeholder);
    // BlurHash pixels are opaque, so they need no premultiplying.
    return { width, height, rgba: new Uint8Array(decodeBlurhash(blurhash, width, height).buffer) };
  }
  const decoded = thumbHashToRGBA(thumbhashBytes(placeholder.thumbhash));
  const rgba = new Uint8Array(decoded.rgba);
  premultiply(rgba);
  return { width: decoded.w, height: decoded.h, rgba };
}

const decoded = new Map<string, { image: Promise<NativeImage>; bytes: number }>();
const MAX_DECODED = 200;
/** Decoded placeholder pixels kept, at most: 200 default-size BlurHashes are 0.8 MiB. */
const MAX_DECODED_BYTES = 4 * 1024 * 1024;
let decodedBytes = 0;

function forget(id: string) {
  const found = decoded.get(id);
  if (found === undefined) return;
  decoded.delete(id);
  decodedBytes -= found.bytes;
}

/** Drops the oldest decoded placeholders until `count` and `bytes` hold. */
function trimDecoded() {
  const share = [1, 0.5, 0][pressure()]!;
  const count = MAX_DECODED * share;
  const bytes = MAX_DECODED_BYTES * share;
  for (const id of decoded.keys()) {
    if (decoded.size <= count && decodedBytes <= bytes) break;
    forget(id);
  }
}

// Pressure from the shared frame scheduler: keep half under moderate pressure, none under critical.
// Views showing a placeholder keep their image; only the cache's references go.
onPressure((level, previous) => {
  if (level > previous) trimDecoded();
});

/** Decoded placeholders held now, for tests and profiling. */
export function placeholderCacheStats() {
  return { entries: decoded.size, bytes: decodedBytes };
}

/**
 * The placeholder as a native image, decoded once per hash and kept for the next view that shows
 * it. The hash is checked at once (a malformed one throws a TypeError); decoding runs in a frame
 * slice of the shared scheduler, not inside the render or commit that asked for it.
 */
export function placeholderImage(placeholder: HashPlaceholder): Promise<NativeImage> {
  // Capture the target once so recovery before the slice cannot change what the cache key describes.
  const size =
    "blurhash" in placeholder
      ? blurhashSize(placeholder.width, placeholder.height, MAX_BLURHASH_SIDE >> pressure())
      : undefined;
  const id =
    "blurhash" in placeholder
      ? `b:${placeholder.blurhash}:${size!.width}x${size!.height}`
      : `t:${placeholder.thumbhash}`;
  connectPressure();
  const found = decoded.get(id);
  if (found !== undefined) {
    // Most recently used goes last.
    decoded.delete(id);
    decoded.set(id, found);
    return found.image;
  }
  validate(placeholder);
  const image = new Promise<NativeImage>((resolve, reject) => {
    defer(
      () => {
        try {
          const pixels = decodePlaceholder(size ? { ...placeholder, ...size } : placeholder);
          const entry = decoded.get(id);
          if (entry?.image === image) {
            decodedBytes += pixels.rgba.byteLength - entry.bytes;
            entry.bytes = pixels.rgba.byteLength;
            trimDecoded();
          }
          ImageFactory.loadFromRawPixelDataAsync({
            buffer: pixels.rgba.buffer.slice(
              pixels.rgba.byteOffset,
              pixels.rgba.byteOffset + pixels.rgba.byteLength,
            ) as ArrayBuffer,
            width: pixels.width,
            height: pixels.height,
            pixelFormat: "RGBA",
          }).then(resolve, reject);
        } catch (error) {
          reject(error);
        }
      },
      { label: "image.placeholder", estimateMs: 2 },
    );
  });
  // Estimated until decoded: a BlurHash's size is known now, a ThumbHash's at most 32 x 32.
  const estimate = size !== undefined ? size.width * size.height * 4 : 32 * 32 * 4;
  decoded.set(id, { image, bytes: estimate });
  decodedBytes += estimate;
  trimDecoded();
  image.catch(() => {
    if (decoded.get(id)?.image === image) forget(id);
  });
  return image;
}
