import { describe, expect, it, vi } from "vite-plus/test";
import type { AnyFlyck } from "../router/createRouter";
import { firstLoadSettled } from "./firstLoad";

describe("firstLoadSettled", () => {
  it("settles when the launch rejects and is shared per router", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const router = { launched: Promise.reject(new Error("boom")) } as unknown as AnyFlyck;
    const first = firstLoadSettled(router);
    expect(firstLoadSettled(router)).toBe(first);
    await expect(first).resolves.toBeUndefined();
    error.mockRestore();
  });
});
