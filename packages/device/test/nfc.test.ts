import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  cancelNfc,
  isNfcEnabled,
  isNfcSupported,
  Ndef,
  NfcError,
  readTag,
  setNfcNatives,
  TNF,
  writeTag,
} from "../nfc/src/index";

type NativeNfc = NonNullable<NonNullable<Parameters<typeof setNfcNatives>[0]>["native"]>;

const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;

function fakeNfc(overrides: Partial<Record<keyof NativeNfc, unknown>> = {}) {
  const calls: unknown[][] = [];
  const native = {
    isSupported: () => true,
    isEnabled: () => true,
    read: async (...args: unknown[]) => {
      calls.push(["read", ...args]);
      return {
        id: "04a2",
        techTypes: ["Ndef", "NfcA"],
        records: [{ tnf: 1, type: bytes("U"), id: new ArrayBuffer(0), payload: new Uint8Array([4, 0x61]).buffer }],
        writable: true,
        maxSize: 137,
      };
    },
    write: async (records: unknown, ...args: unknown[]) => {
      calls.push(["write", records, ...args]);
      return { techTypes: ["Ndef"], records, writable: true, maxSize: 137 };
    },
    cancel: () => void calls.push(["cancel"]),
    ...overrides,
  } as unknown as NativeNfc;
  return { native, calls };
}

afterEach(() => setNfcNatives());

describe("availability", () => {
  it("reports no NFC when the native module is missing, without throwing", () => {
    expect(isNfcSupported()).toBe(false);
    expect(isNfcEnabled()).toBe(false);
    expect(() => cancelNfc()).not.toThrow();
  });

  it("rejects unsupported and disabled before starting a session", async () => {
    const unsupported = fakeNfc({ isSupported: () => false });
    setNfcNatives({ native: unsupported.native });
    await expect(readTag()).rejects.toMatchObject({ name: "NfcError", code: "unsupported" });
    const off = fakeNfc({ isEnabled: () => false });
    setNfcNatives({ native: off.native });
    await expect(readTag()).rejects.toMatchObject({ code: "disabled" });
    expect([...unsupported.calls, ...off.calls]).toEqual([]);
  });
});

describe("readTag", () => {
  it("reads records as bytes, with the session options passed through", async () => {
    const { native, calls } = fakeNfc();
    setNfcNatives({ native });
    const tag = await readTag({ alertMessage: "Tap your card", timeout: 10_000 });
    expect(calls).toEqual([["read", "Tap your card", 10_000]]);
    expect(tag.id).toBe("04a2");
    expect(tag.records).toHaveLength(1);
    expect(Ndef.readUri(tag.records[0]!)).toBe("https://a");
  });

  it("maps native failures to error codes", async () => {
    const { native } = fakeNfc({
      read: async () => {
        throw new Error("cancelled: The app left the foreground.");
      },
    });
    setNfcNatives({ native });
    const error = await readTag().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(NfcError);
    expect(error).toMatchObject({ code: "cancelled", message: "The app left the foreground." });
  });

  it("an abort signal cancels the native session", async () => {
    let reject!: (error: Error) => void;
    const { native, calls } = fakeNfc({
      read: () => new Promise((_, fail) => (reject = fail)),
      cancel: () => {
        calls.push(["cancel"]);
        reject(new Error("cancelled: The scan was cancelled."));
      },
    });
    setNfcNatives({ native });
    const controller = new AbortController();
    const pending = readTag({ signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: "cancelled" });
    expect(calls).toEqual([["cancel"]]);
  });

  it("an already aborted signal never starts a session", async () => {
    const { native, calls } = fakeNfc();
    setNfcNatives({ native });
    const controller = new AbortController();
    controller.abort();
    await expect(readTag({ signal: controller.signal })).rejects.toMatchObject({ code: "cancelled" });
    expect(calls).toEqual([]);
  });

  it("rejects a bad timeout", async () => {
    setNfcNatives({ native: fakeNfc().native });
    await expect(readTag({ timeout: -1 })).rejects.toThrow(RangeError);
  });
});

describe("writeTag", () => {
  it("copies records to native buffers", async () => {
    const { native, calls } = fakeNfc();
    setNfcNatives({ native });
    const record = Ndef.text("hola", "es");
    await writeTag([record]);
    const [, records] = calls[0] as [string, { tnf: number; type: ArrayBuffer; payload: ArrayBuffer }[]];
    expect(records[0]!.tnf).toBe(TNF.wellKnown);
    expect(new TextDecoder().decode(records[0]!.type)).toBe("T");
    expect(new Uint8Array(records[0]!.payload)).toEqual(record.payload);
    // A copy: changing the record afterwards doesn't change what was sent.
    record.payload[0] = 9;
    expect(new Uint8Array(records[0]!.payload)[0]).toBe(2);
  });

  it("refuses no records or a bad tnf", () => {
    setNfcNatives({ native: fakeNfc().native });
    expect(() => writeTag([])).toThrow(RangeError);
    expect(() => writeTag([{ ...Ndef.uri("https://flyck.dev"), tnf: 9 }])).toThrow("tnf must be 0 to 7");
  });

  it("reports a read-only tag", async () => {
    const { native } = fakeNfc({
      write: async () => {
        throw new Error("read-only: The tag can't be written.");
      },
    });
    setNfcNatives({ native });
    await expect(writeTag([Ndef.text("x")])).rejects.toMatchObject({ code: "read-only" });
  });
});

describe("Ndef", () => {
  it("round-trips text and URI records", () => {
    expect(Ndef.readText(Ndef.text("Hello", "en"))).toBe("Hello");
    const uri = Ndef.uri("https://www.flyck.dev/tag");
    expect(uri.payload[0]).toBe(2);
    expect(Ndef.readUri(uri)).toBe("https://www.flyck.dev/tag");
    expect(Ndef.readUri(Ndef.uri("custom:thing"))).toBe("custom:thing");
    expect(Ndef.readText(uri)).toBeNull();
    expect(Ndef.readUri(Ndef.mime("application/json", "{}"))).toBeNull();
  });
});
