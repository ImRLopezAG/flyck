import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { appStateOf, reportAppState, resetAppStates, subscribeAppState } from "./appState";
import { connectQueryFocus, resetQueryFocus, setQueryFocusManager } from "./focusManager";

afterEach(() => {
  resetQueryFocus();
  resetAppStates();
  setQueryFocusManager(undefined);
});

describe("connectQueryFocus", () => {
  it("counts the app focused while any window is active, and stops counting a closed one", () => {
    const setFocused = vi.fn();
    const setEventListener = vi.fn((setup: (set: (focused?: boolean) => void) => unknown) => void setup(setFocused));
    setQueryFocusManager({ setEventListener });
    const context = { queryClient: {} };
    const connect = (id: string) =>
      connectQueryFocus(
        context,
        (listener) => subscribeAppState(id, listener),
        () => appStateOf(id),
      );
    const stopA = connect("a");
    connect("b");
    expect(setEventListener).toHaveBeenCalledTimes(1);
    reportAppState("a", "background");
    expect(setFocused).not.toHaveBeenCalled();
    reportAppState("b", "background");
    expect(setFocused).toHaveBeenLastCalledWith(false);
    reportAppState("a", "active");
    expect(setFocused).toHaveBeenLastCalledWith(true);
    stopA();
    expect(setFocused).toHaveBeenLastCalledWith(false);
  });
});
