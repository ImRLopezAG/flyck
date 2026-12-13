import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/Nfc";

/** One NDEF record as it is on the tag. */
export interface NativeNdefRecord {
  /** The type name format, 0 to 7: 1 is a well-known type such as text or URI, 2 a MIME type. */
  tnf: number;
  type: ArrayBuffer;
  id: ArrayBuffer;
  payload: ArrayBuffer;
}

/** A tag a session read or wrote. */
export interface NativeTag {
  /** The tag's identifier as hex, where the platform gives one (Android only). */
  id?: string;
  /** The technologies the platform reports, such as `Ndef` or `NfcA`. */
  techTypes: string[];
  /** The NDEF message's records: what was read, or what was written. Empty for a blank tag. */
  records: NativeNdefRecord[];
  writable: boolean;
  /** Bytes the tag holds for an NDEF message, 0 when unknown. */
  maxSize: number;
}

/**
 * NDEF tag reading and writing: Core NFC's `NFCNDEFReaderSession` on iOS, which shows the system
 * scan sheet with `alertMessage`, and reader mode on Android, which runs only while the app is in
 * the foreground. One session runs at a time. Errors start with a code: `unsupported:`,
 * `disabled:`, `cancelled:`, `timeout:`, `busy:`, `read-only:`, `too-large:`, `not-ndef:` or `io:`.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridNfc" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridNfc" },
})
export declare class Nfc extends HybridObject {
  public constructor();
  /** Whether the device has an NFC reader apps can use. */
  isSupported(): boolean;
  /** Whether NFC is turned on. On iOS it always is where it is supported. */
  isEnabled(): boolean;
  /** Waits for a tag and reads its NDEF message. */
  read(alertMessage: string, timeoutMs: number): Promise<NativeTag>;
  /** Waits for a tag and writes `records` to it, formatting a blank NDEF-formatable tag on Android. */
  write(records: NativeNdefRecord[], alertMessage: string, timeoutMs: number): Promise<NativeTag>;
  /** Ends the running session; its promise rejects with `cancelled:`. */
  cancel(): void;
}
