import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const created: string[] = [];
const natives: Record<string, Record<string, unknown>> = {};
let missing = false;

vi.mock("nitro-core", () => ({
  NitroModules: {
    getHybridClass(name: string) {
      if (missing) throw new Error(`no hybrid class ${name}`);
      return function Hybrid() {
        created.push(name);
        return (natives[name] ??= {});
      };
    },
  },
}));

import { clipboard, useClipboard } from "./clipboard";
import { haptics } from "./haptics";
import { imagePicker } from "./imagePicker";

/** Replaces what the named native module does; instances are cached, so the object stays the same. */
function native(name: string, methods: Record<string, unknown>) {
  const target = (natives[name] ??= {});
  for (const key of Object.keys(target)) delete target[key];
  Object.assign(target, methods);
}

beforeEach(() => {
  missing = false;
});

describe("haptics", () => {
  it("plays impact, notify and selection with their defaults", () => {
    const calls: unknown[][] = [];
    native("haptics.Haptics", {
      impact: (...args: unknown[]) => calls.push(["impact", ...args]),
      notify: (...args: unknown[]) => calls.push(["notify", ...args]),
      selection: () => calls.push(["selection"]),
    });
    haptics.impact();
    haptics.impact("rigid");
    haptics.notify();
    haptics.notify("error");
    haptics.selection();
    expect(calls).toEqual([
      ["impact", "medium"],
      ["impact", "rigid"],
      ["notify", "success"],
      ["notify", "error"],
      ["selection"],
    ]);
  });

  it("creates only its own native module", () => {
    haptics.selection();
    expect(created).toEqual(["haptics.Haptics"]);
  });

  it("names the package to install when its native module is missing", async () => {
    vi.resetModules();
    missing = true;
    const fresh = await import("./haptics");
    expect(() => fresh.haptics.selection()).toThrow("@flyck/device/haptics");
  });
});

describe("clipboard", () => {
  it("writes, reads and checks text without reading it", async () => {
    let text: string | undefined;
    native("clipboard.Clipboard", {
      set: (value: string) => (text = value),
      get: async () => text,
      hasText: () => text !== undefined,
    });
    expect(clipboard.hasText()).toBe(false);
    clipboard.set("hello");
    expect(clipboard.hasText()).toBe(true);
    expect(await clipboard.get()).toBe("hello");
  });

  it("shares a single native change handler until the final clipboard reader unmounts", () => {
    const name = "clipboard.Clipboard";
    native(name, { hasText: () => false });
    const target = natives[name]!;
    function Reader() {
      useClipboard();
      return null;
    }
    let a!: ReturnType<typeof create>;
    let b!: ReturnType<typeof create>;
    act(() => {
      a = create(createElement(Reader));
    });
    const handler = target.onChange;
    expect(handler).toBeTypeOf("function");
    act(() => {
      b = create(createElement(Reader));
    });
    expect(target.onChange).toBe(handler);
    act(() => a.unmount());
    expect(target.onChange).toBe(handler);
    act(() => b.unmount());
    expect(target.onChange).toBeUndefined();
  });

  it("resolves undefined when the clipboard has no text", async () => {
    native("clipboard.Clipboard", { get: async () => null });
    expect(await clipboard.get()).toBeUndefined();
  });
});

describe("a helper that is not installed", () => {
  it("throws an error naming the package instead of crashing", async () => {
    vi.resetModules();
    missing = true;
    const fresh = await import("./clipboard");
    expect(() => fresh.clipboard.set("x")).toThrow("this needs @flyck/device/clipboard");
    await expect(fresh.clipboard.get()).rejects.toThrow("@flyck/device/clipboard");
    const picker = await import("./imagePicker");
    await expect(picker.imagePicker.pick()).rejects.toThrow("@flyck/device/image-picker");
    const reviews = await import("./review");
    await expect(reviews.review.request()).rejects.toThrow("@flyck/device/review");
  });
});

describe("imagePicker", () => {
  it("passes defaults and returns the picked items", async () => {
    const item = {
      uri: "file:///a.jpg",
      type: "image",
      width: 1,
      height: 2,
      mimeType: "image/jpeg",
      fileName: "a.jpg",
    };
    const pick = vi.fn(async () => [item]);
    native("imagepicker.ImagePicker", { pick });
    expect(await imagePicker.pick()).toEqual([item]);
    expect(pick).toHaveBeenCalledWith({ media: "images", limit: 1, quality: 1 });
    await imagePicker.pick({ media: "all", limit: 5, quality: 0.5 });
    expect(pick).toHaveBeenLastCalledWith({ media: "all", limit: 5, quality: 0.5 });
  });

  it("rejects a pick while another is open, and allows one once it settles", async () => {
    let settle: (items: never[]) => void = () => {};
    const pick = vi.fn(() => new Promise<never[]>((resolve) => (settle = resolve)));
    native("imagepicker.ImagePicker", { pick });
    const first = imagePicker.pick();
    await expect(imagePicker.pick()).rejects.toThrow(/already open/);
    settle([]);
    expect(await first).toEqual([]);
    const second = imagePicker.pick();
    settle([]);
    expect(await second).toEqual([]);
    expect(pick).toHaveBeenCalledTimes(2);
  });

  it("rejects a limit or quality out of range before opening the picker", async () => {
    const pick = vi.fn(async () => []);
    native("imagepicker.ImagePicker", { pick });
    await expect(imagePicker.pick({ limit: 0 })).rejects.toThrow(RangeError);
    await expect(imagePicker.pick({ limit: 1.5 })).rejects.toThrow(RangeError);
    await expect(imagePicker.pick({ quality: 2 })).rejects.toThrow(RangeError);
    expect(pick).not.toHaveBeenCalled();
  });
});
