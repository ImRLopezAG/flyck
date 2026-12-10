import { describe, expect, it, vi } from "vite-plus/test";
import { askToLeave, leaveDialog } from "./leave";

const flush = async () => {};

describe("leaving a form with unsaved changes", () => {
  it("removes the screen when the user discards", async () => {
    const proceed = vi.fn();
    askToLeave({ submitting: () => false, byRouter: false, confirm: async () => true, proceed });
    await flush();
    expect(proceed).toHaveBeenCalledTimes(1);
  });

  it("keeps the screen when the user keeps editing", async () => {
    const proceed = vi.fn();
    askToLeave({ submitting: () => false, byRouter: false, confirm: async () => false, proceed });
    await flush();
    expect(proceed).not.toHaveBeenCalled();
  });

  it("leaves without asking when the form is clean, as right after a save", () => {
    const proceed = vi.fn();
    const confirm = vi.fn(async () => true);
    askToLeave({ submitting: () => false, dirty: () => false, byRouter: false, confirm, proceed });
    expect(proceed).toHaveBeenCalledOnce();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("lets a router navigation made while submitting through without asking", () => {
    const proceed = vi.fn();
    const confirm = vi.fn(async () => false);
    askToLeave({ submitting: () => true, byRouter: true, confirm, proceed });
    expect(confirm).not.toHaveBeenCalled();
    expect(proceed).toHaveBeenCalledTimes(1);
  });

  it("still asks when the user goes back during a pending submit and discards", async () => {
    const proceed = vi.fn();
    const confirm = vi.fn(async () => true);
    askToLeave({ submitting: () => true, byRouter: false, confirm, proceed });
    expect(proceed).not.toHaveBeenCalled();
    await flush();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(proceed).toHaveBeenCalledTimes(1);
  });

  it("still asks when the user goes back during a pending submit and keeps editing", async () => {
    const proceed = vi.fn();
    const confirm = vi.fn(async () => false);
    askToLeave({ submitting: () => true, byRouter: false, confirm, proceed });
    await flush();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(proceed).not.toHaveBeenCalled();
  });

  it("keeps the screen when the dialog fails", async () => {
    const proceed = vi.fn();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    askToLeave({
      submitting: () => false,
      byRouter: false,
      confirm: () => Promise.reject(new Error("no module")),
      proceed,
    });
    await flush();
    expect(proceed).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("asks with localized defaults the app can override", async () => {
    const shown: { title?: string; message?: string; actions?: readonly { title: string; role?: string }[] }[] = [];
    const show = async (options: (typeof shown)[number]) => {
      shown.push(options);
      return options.actions?.find((action) => action.role === "destructive") ?? null;
    };
    expect(await leaveDialog({}, show as never)()).toBe(true);
    expect(shown[0]).toMatchObject({
      title: "Discard changes?",
      actions: [
        { title: "Keep editing", role: "cancel" },
        { title: "Discard", role: "destructive" },
      ],
    });
    await leaveDialog({ title: "Lose the draft?", discard: "Lose it" }, show as never)();
    expect(shown[1]).toMatchObject({ title: "Lose the draft?", actions: [{}, { title: "Lose it" }] });
    expect(await leaveDialog({ confirm: () => false }, show as never)()).toBe(false);
    expect(shown).toHaveLength(2);
  });
});
