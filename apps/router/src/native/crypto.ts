import type { SecureRandom } from "../specs/SecureRandom.nitro";
import { loadHybrid } from "./hybrid";

type RandomSource = Pick<SecureRandom, "getRandomBytes">;
type Crypto = {
  getRandomValues?: <T extends ArrayBufferView | null>(array: T) => T;
  randomUUID?: () => string;
};

/**
 * Gives `target.crypto` the `getRandomValues` and `randomUUID` the Nitro UI runtime lacks,
 * backed by the native secure random source. Leaves existing implementations alone.
 */
export function installCrypto(target: { crypto?: Crypto }, source: RandomSource | undefined): void {
  if (source === undefined) return;
  const crypto: Crypto = target.crypto ?? (target.crypto = {});
  if (crypto.getRandomValues === undefined) {
    crypto.getRandomValues = (array) => {
      if (array === null) return array;
      const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
      if (bytes.length > 65_536) throw new Error("getRandomValues: at most 65536 bytes.");
      bytes.set(source.getRandomBytes(bytes.length));
      return array;
    };
  }
  if (crypto.randomUUID === undefined) {
    const getRandomValues = crypto.getRandomValues;
    crypto.randomUUID = () => {
      const bytes = getRandomValues(new Uint8Array(16));
      bytes[6] = (bytes[6]! & 0x0f) | 0x40;
      bytes[8] = (bytes[8]! & 0x3f) | 0x80;
      const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    };
  }
}

let installed = false;

/** Installs the polyfill on `globalThis` once, when the native module is present. */
export function ensureCrypto(): void {
  if (installed) return;
  installed = true;
  installCrypto(globalThis as { crypto?: Crypto }, loadHybrid<SecureRandom>("SecureRandom"));
}
