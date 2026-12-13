import { NitroModules } from "nitro-core";
import type { Nfc as NativeNfc, NativeNdefRecord, NativeTag } from "./specs/Nfc.nitro";

/** Why an NFC session failed. */
export type NfcErrorCode =
  | "unsupported"
  | "disabled"
  | "cancelled"
  | "timeout"
  | "busy"
  | "read-only"
  | "too-large"
  | "not-ndef"
  | "io";

/** A failed NFC session, with a `code` to branch on. */
export class NfcError extends Error {
  override readonly name = "NfcError";
  constructor(
    readonly code: NfcErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}

/** NDEF type name formats. */
export const TNF = {
  empty: 0,
  wellKnown: 1,
  mime: 2,
  absoluteUri: 3,
  external: 4,
  unknown: 5,
  unchanged: 6,
} as const;

/** One NDEF record. Build common ones with `Ndef`. */
export interface NdefRecord {
  tnf: number;
  type: Uint8Array;
  id: Uint8Array;
  payload: Uint8Array;
}

export interface NfcTag {
  /** The tag's identifier as hex where the platform gives one: Android only. */
  id: string | null;
  techTypes: string[];
  records: NdefRecord[];
  writable: boolean;
  /** Bytes available for an NDEF message, 0 when unknown. */
  maxSize: number;
}

export interface NfcSessionOptions {
  /** The text on iOS's scan sheet. Android shows none. */
  alertMessage?: string;
  /** Give up after this many milliseconds with code `timeout`. Defaults to 30 000; iOS stops at 60 000. */
  timeout?: number;
  /** Ends the session with code `cancelled`. */
  signal?: AbortSignal;
}

const CODES = /\b(unsupported|disabled|cancelled|timeout|busy|read-only|too-large|not-ndef|io): /;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

let override: NativeNfc | undefined;
let created: NativeNfc | undefined;

function native(): NativeNfc {
  if (override !== undefined) return override;
  if (created !== undefined) return created;
  try {
    const Hybrid = NitroModules.getHybridClass("nfc.Nfc") as new () => NativeNfc;
    created = new Hybrid();
    return created;
  } catch (cause) {
    throw new NfcError(
      "unsupported",
      'flyck: NFC needs @flyck/device/nfc\'s native module. List "nfc" in the @flyck/device/plugin "modules" option (or use "auto"), add an "nfc" usage string to @flyck/permissions/plugin, run flyck prepare and flyck setup, and rebuild the app.',
      { cause },
    );
  }
}

/** Replaces the native module, such as with a fake in a test. Pass nothing to restore it. */
export function setNfcNatives(next?: { native?: NativeNfc }) {
  override = next?.native;
}

function toError(error: unknown): NfcError {
  if (error instanceof NfcError) return error;
  const message = error instanceof Error ? error.message : String(error);
  const match = CODES.exec(message);
  if (match === null) return new NfcError("io", message, { cause: error });
  return new NfcError(match[1] as NfcErrorCode, message.slice(match.index + match[0].length), { cause: error });
}

const view = (buffer: ArrayBuffer) => new Uint8Array(buffer);
const copy = (bytes: Uint8Array): ArrayBuffer => bytes.slice().buffer as ArrayBuffer;

function fromNative(tag: NativeTag): NfcTag {
  return {
    id: tag.id ?? null,
    techTypes: tag.techTypes,
    records: tag.records.map((record) => ({
      tnf: record.tnf,
      type: view(record.type),
      id: view(record.id),
      payload: view(record.payload),
    })),
    writable: tag.writable,
    maxSize: tag.maxSize,
  };
}

function toNative(record: NdefRecord): NativeNdefRecord {
  if (!Number.isInteger(record.tnf) || record.tnf < 0 || record.tnf > 7)
    throw new RangeError(`flyck: an NDEF record's tnf must be 0 to 7, not ${record.tnf}.`);
  return { tnf: record.tnf, type: copy(record.type), id: copy(record.id), payload: copy(record.payload) };
}

/** Whether the device has an NFC reader apps can use. False when the native module is missing. */
export function isNfcSupported(): boolean {
  try {
    return native().isSupported();
  } catch {
    return false;
  }
}

/** Whether NFC is on. Android users can turn it off in Settings; iOS has no switch. */
export function isNfcEnabled(): boolean {
  try {
    return native().isEnabled();
  } catch {
    return false;
  }
}

async function session(
  run: (module: NativeNfc, alert: string, timeout: number) => Promise<NativeTag>,
  options: NfcSessionOptions,
  verb: string,
) {
  const { alertMessage = `Hold your device near the tag to ${verb} it.`, timeout = 30_000, signal } = options;
  if (!(timeout > 0)) throw new RangeError(`flyck: an NFC session needs a positive timeout, not ${timeout}.`);
  if (signal?.aborted) throw new NfcError("cancelled", "The scan was cancelled.");
  const module = native();
  if (!module.isSupported()) throw new NfcError("unsupported", "This device has no NFC reader.");
  if (!module.isEnabled()) throw new NfcError("disabled", "NFC is turned off in Settings.");
  const abort = () => module.cancel();
  signal?.addEventListener("abort", abort, { once: true });
  try {
    return fromNative(await run(module, alertMessage, timeout));
  } catch (error) {
    throw toError(error);
  } finally {
    signal?.removeEventListener("abort", abort);
  }
}

/**
 * Waits for a tag and reads its NDEF message. On iOS the system shows its scan sheet; on Android
 * reader mode runs while the app stays in the foreground. Rejects with an `NfcError`.
 */
export function readTag(options: NfcSessionOptions = {}): Promise<NfcTag> {
  return session((module, alert, timeout) => module.read(alert, timeout), options, "read");
}

/** Waits for a tag and writes `records` to it. Rejects with `read-only`, `too-large` or another `NfcError`. */
export function writeTag(records: readonly NdefRecord[], options: NfcSessionOptions = {}): Promise<NfcTag> {
  if (records.length === 0) throw new RangeError("flyck: writeTag needs at least one NDEF record.");
  const nativeRecords = records.map(toNative);
  return session((module, alert, timeout) => module.write(nativeRecords, alert, timeout), options, "write");
}

/** Ends the running read or write, which rejects with `cancelled`. Does nothing without one. */
export function cancelNfc(): void {
  if (override === undefined && created === undefined) return;
  native().cancel();
}

/** URI record prefixes, by the code in the payload's first byte (NFC Forum URI RTD). */
const URI_PREFIXES = [
  "",
  "http://www.",
  "https://www.",
  "http://",
  "https://",
  "tel:",
  "mailto:",
  "ftp://anonymous:anonymous@",
  "ftp://ftp.",
  "ftps://",
  "sftp://",
  "smb://",
  "nfs://",
  "ftp://",
  "dav://",
  "news:",
  "telnet://",
  "imap:",
  "rtsp://",
  "urn:",
  "pop:",
  "sip:",
  "sips:",
  "tftp:",
  "btspp://",
  "btl2cap://",
  "btgoep://",
  "tcpobex://",
  "irdaobex://",
  "file://",
  "urn:epc:id:",
  "urn:epc:tag:",
  "urn:epc:pat:",
  "urn:epc:raw:",
  "urn:epc:",
  "urn:nfc:",
];

const isType = (record: NdefRecord, type: string) =>
  record.tnf === TNF.wellKnown && decoder.decode(record.type) === type;

/** Builds and reads the common NDEF records. */
export const Ndef = {
  /** A well-known text record in UTF-8. */
  text(text: string, language = "en"): NdefRecord {
    const lang = encoder.encode(language);
    if (lang.length > 63) throw new RangeError("flyck: an NDEF text record's language code is at most 63 bytes.");
    const body = encoder.encode(text);
    const payload = new Uint8Array(1 + lang.length + body.length);
    payload[0] = lang.length;
    payload.set(lang, 1);
    payload.set(body, 1 + lang.length);
    return { tnf: TNF.wellKnown, type: encoder.encode("T"), id: new Uint8Array(), payload };
  },
  /** A well-known URI record, with the longest standard prefix abbreviated. */
  uri(uri: string): NdefRecord {
    let code = 0;
    for (let index = 1; index < URI_PREFIXES.length; index++) {
      const prefix = URI_PREFIXES[index]!;
      if (uri.startsWith(prefix) && prefix.length > URI_PREFIXES[code]!.length) code = index;
    }
    const rest = encoder.encode(uri.slice(URI_PREFIXES[code]!.length));
    const payload = new Uint8Array(1 + rest.length);
    payload[0] = code;
    payload.set(rest, 1);
    return { tnf: TNF.wellKnown, type: encoder.encode("U"), id: new Uint8Array(), payload };
  },
  /** A MIME-typed record, such as `application/json`. */
  mime(mimeType: string, data: Uint8Array | string): NdefRecord {
    const payload = typeof data === "string" ? encoder.encode(data) : data;
    return { tnf: TNF.mime, type: encoder.encode(mimeType), id: new Uint8Array(), payload };
  },
  /** The text of a text record, or null for any other record. */
  readText(record: NdefRecord): string | null {
    if (!isType(record, "T") || record.payload.length === 0) return null;
    const status = record.payload[0]!;
    const langLength = status & 0x3f;
    const body = record.payload.subarray(1 + langLength);
    // Bit 7 marks UTF-16.
    return status & 0x80 ? new TextDecoder("utf-16").decode(body) : decoder.decode(body);
  },
  /** The URI of a URI record, or null for any other record. */
  readUri(record: NdefRecord): string | null {
    if (!isType(record, "U") || record.payload.length === 0) return null;
    const prefix = URI_PREFIXES[record.payload[0]!] ?? "";
    return prefix + decoder.decode(record.payload.subarray(1));
  },
};
