import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { reportAppState, resetAppStates, setConnectingWindow, subscribePrimaryAppState } from "./appState";

afterEach(resetAppStates);

describe("subscribePrimaryAppState", () => {
  it("hears the primary window even when added before it connected", () => {
    const listener = vi.fn();
    subscribePrimaryAppState(listener);
    setConnectingWindow("w1");
    setConnectingWindow("w2");
    reportAppState("w2", "background");
    expect(listener).not.toHaveBeenCalled();
    reportAppState("w1", "background");
    reportAppState("w1", "active");
    expect(listener).toHaveBeenLastCalledWith("active", "background");
  });
});

describe("forgetWindow", () => {
  it("drops a gone window's state and promotes the next window to primary", async () => {
    const { appStateOf, forgetWindow, primaryWindow } = await import("./appState");
    setConnectingWindow("w1");
    setConnectingWindow("w2");
    reportAppState("w1", "background");
    forgetWindow("w1");
    expect(primaryWindow()).toBe("w2");
    expect(appStateOf("w1")).toBe("active");
  });
});
