// device — begin
import { describe, expect, it } from "nitro-ui-harness";
import { clipboard, haptics, imagePicker, review } from "nitro-router/device";

// Each helper's native module is linked and answers. The photo picker's sheet, the review prompt and
// the paste prompt need a person, so they run on the simulator and emulator with the device tools.

describe("haptics", () => {
  it("plays every impact style, notification and the selection tick without throwing", () => {
    for (const style of ["light", "medium", "heavy", "soft", "rigid"] as const) haptics.impact(style);
    for (const type of ["success", "warning", "error"] as const) haptics.notify(type);
    haptics.selection();
  });
});

describe("clipboard", () => {
  it("reads back text the app copied, and reports it without reading", async () => {
    const text = `device-helpers ${Date.now()}`;
    clipboard.set(text);
    expect(clipboard.hasText()).toBe(true);
    // Android only lets the focused app read; the harness runs focused.
    expect(await clipboard.get()).toBe(text);
  });
});

describe("imagePicker", () => {
  it("rejects a limit or quality out of range before opening the picker", async () => {
    await expect(imagePicker.pick({ limit: 0 })).rejects.toThrow();
    await expect(imagePicker.pick({ quality: 2 })).rejects.toThrow();
  });
});
// Last: iOS debug builds show the review sheet, which would cover a later test.
describe("review", () => {
  it("hands the request to the system and resolves", async () => {
    await expect(review.request()).resolves.toBeUndefined();
  });
});
// device — end
