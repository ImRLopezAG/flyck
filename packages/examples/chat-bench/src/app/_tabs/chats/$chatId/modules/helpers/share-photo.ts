import { share, type ShareAnchorView } from "@flyck/share";
import { photos } from "../../../../../../lib/assets";
import { textMetrics } from "../../../../../modules/helpers/conversation";

/**
 * Shares a photo message's image through the system share sheet. The photo is a bundled asset,
 * not a file, so it is encoded and written to the cache folder first, where @flyck/share takes it.
 */
export async function sharePhoto(file: string, anchor?: ShareAnchorView): Promise<void> {
  await share({ files: [await photoFile(file)], anchor });
}

/** A bundled photo as a JPEG file in the cache folder, named `name`; returns its path. */
export async function photoFile(file: string, name = file.replace(/\.\w+$/, ".jpg")): Promise<string> {
  const loader = photos[file];
  if (loader === undefined) throw new Error(`No photo named ${file}`);
  const image = await loader.loadImage();
  const encoded = image.toEncodedImageData("jpg", 90);
  return textMetrics().writeCacheFile(name, base64(encoded.buffer));
}

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Base64 of bytes. Hermes has no btoa for binary data, so it is spelled out. */
export function base64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const parts: string[] = [];
  let chunk = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index]!;
    const b = bytes[index + 1];
    const c = bytes[index + 2];
    chunk +=
      ALPHABET[a >> 2]! +
      ALPHABET[((a & 3) << 4) | ((b ?? 0) >> 4)]! +
      (b === undefined ? "=" : ALPHABET[((b & 15) << 2) | ((c ?? 0) >> 6)]!) +
      (c === undefined ? "=" : ALPHABET[c & 63]!);
    if (chunk.length >= 8192) {
      parts.push(chunk);
      chunk = "";
    }
  }
  parts.push(chunk);
  return parts.join("");
}
