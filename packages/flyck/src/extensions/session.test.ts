import { describe, expect, it, vi } from "vite-plus/test";
import { observeAuth, publishAuth } from "./session";

describe("publishAuth", () => {
  it("doesn't re-notify across a loading phase and keeps going past a throwing observer", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const later = vi.fn();
    const stopA = observeAuth(() => {
      throw new Error("boom");
    });
    const stopB = observeAuth(later);
    publishAuth({ status: "signedIn", userId: "session-test" });
    publishAuth({ status: "loading" });
    publishAuth({ status: "signedIn", userId: "session-test" });
    expect(later).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(1);
    stopA();
    stopB();
    error.mockRestore();
  });
});
