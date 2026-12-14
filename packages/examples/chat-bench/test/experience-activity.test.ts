/// <reference types="bun" />
import { expect, mock, test } from "bun:test";

const end = mock(() => {});
const unsubscribe = mock(() => {});
const update = mock((_state: { progress: number }) => {});
const start = mock((_name: string, _options: unknown) => ({
  end,
  update,
  surface: "island",
  onSurfaceChange: () => unsubscribe,
}));
void mock.module("@flyck/activity", () => ({ LiveActivity: { canPromote: () => true, start } }));
void mock.module("nitro-ui-core", () => ({ Platform: { OS: "ios" } }));
const { startExport } = await import("../src/experiences/native/export");

test("a dismissed export releases the listener and activity exactly once", () => {
  const notify = mock(() => {});
  const preview = startExport(notify);
  expect(notify).toHaveBeenCalledWith("island");
  preview.update(50);
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ progress: 50 }));
  preview.end();
  preview.end();
  expect(end).toHaveBeenCalledTimes(1);
  expect(unsubscribe).toHaveBeenCalledTimes(1);
});

test("a rejected update releases the handle and falls back to local progress", () => {
  const notify = mock(() => {});
  const preview = startExport(notify);
  update.mockImplementationOnce(() => {
    throw new Error("dismissed");
  });
  preview.update(25);
  expect(notify).toHaveBeenLastCalledWith("none");
  const calls = update.mock.calls.length;
  preview.update(50);
  expect(update).toHaveBeenCalledTimes(calls);
});

test("denial at start keeps the local preview usable", () => {
  start.mockImplementationOnce(() => {
    throw new Error("denied");
  });
  const notify = mock(() => {});
  const preview = startExport(notify);
  expect(notify).toHaveBeenCalledWith("none");
  preview.update(25);
  preview.end();
});
