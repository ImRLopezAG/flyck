import { expect, test } from "bun:test";
import { activityPresentation, syncLabel, transferState } from "../src/experiences/native/status";

const idle = { failed: 0, pending: 0, lastSyncedAt: undefined };

test("sync preserves failed and queued counts while offline", () => {
  expect(syncLabel(false, { ...idle, pushing: true, pending: 2, failed: 1 })).toBe("Offline · 2 pending · 1 failed");
  expect(syncLabel(true, { ...idle, pulling: true })).toBe("Syncing");
  expect(syncLabel(true, { ...idle, failed: 1 })).toBe("Sync interrupted · 1 failed");
  expect(syncLabel(true, { ...idle, pending: 1 })).toBe("Waiting to sync · 1 pending");
  expect(syncLabel(true, idle)).toBe("Online");
  expect(syncLabel(true, { ...idle, lastSyncedAt: 123 })).toBe("Up to date");
});

test("only Android falls back to a notification when promotion isn't available", () => {
  expect(activityPresentation("ios", false)).toBeUndefined();
  expect(activityPresentation("android", false)).toBe("notification");
  expect(activityPresentation("android", true)).toBe("island");
  expect(activityPresentation("ios", true)).toBe("island");
  expect(activityPresentation("unknown", true)).toBeUndefined();
});

test("one bounded progress value drives the title, chip and lock screen", () => {
  expect(transferState("android", 116)).toEqual({
    title: "Studio export",
    text: "Export ready",
    short: "100%",
    progress: 100,
  });
  expect(transferState("ios", 50.5)).toMatchObject({ short: "51%", progress: 51, icon: "square.and.arrow.up" });
  expect(transferState("ios", -3).progress).toBe(0);
  expect(transferState("ios", NaN).progress).toBe(0);
});
