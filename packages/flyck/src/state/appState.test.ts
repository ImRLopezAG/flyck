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
