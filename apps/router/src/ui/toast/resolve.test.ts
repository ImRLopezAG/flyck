import { describe, expect, it } from "vite-plus/test";
import { BUILT_IN_TOAST, resolveToast, rootToastConfig, usesSnackbar, type ToastRootOption } from "./resolve";

const MessageToast = (_props: { from: string; dismiss: () => void }) => null;

describe("resolveToast", () => {
  it("applies built-in defaults, then __root, then the nearest route, then the call", () => {
    const resolved = resolveToast({
      root: { position: "top", duration: 3000, style: { backgroundColor: "#111111", borderRadius: 20 } },
      route: { position: "bottom", style: { borderRadius: 8 } },
      call: { title: "Saved", duration: 1000 },
    });
    expect(resolved).toMatchObject({
      title: "Saved",
      position: "bottom",
      duration: 1000,
      width: BUILT_IN_TOAST.width,
      swipeToDismiss: true,
      style: { backgroundColor: "#111111", borderRadius: 8, textColor: BUILT_IN_TOAST.style.textColor },
    });
  });

  it("merges a variant over the base style before the call's options", () => {
    const resolved = resolveToast({
      root: {
        position: "top",
        style: { backgroundColor: "#111111" },
        variants: { success: { icon: "checkmark.seal", style: { backgroundColor: "#0a7d32" } } },
      },
      route: { position: "bottom" },
      variant: "success",
      call: { title: "Saved", style: { textColor: "#eeeeee" } },
    });
    expect(resolved.position).toBe("bottom");
    expect(resolved.icon).toBe("checkmark.seal");
    expect(resolved.haptic).toBe("success");
    expect(resolved.style).toMatchObject({ backgroundColor: "#0a7d32", textColor: "#eeeeee" });
  });

  it("gives success, error and warning their built-in icon and haptic without any config", () => {
    for (const variant of ["success", "error", "warning"] as const) {
      const resolved = resolveToast({ variant, call: { title: variant } });
      expect(resolved.haptic).toBe(variant);
      expect(resolved.icon).toBeDefined();
    }
  });

  it("carries a custom variant's render component", () => {
    const resolved = resolveToast({
      root: { variants: { message: { render: MessageToast, duration: "infinite" } } },
      variant: "message",
      call: { props: { from: "Ana" } },
    });
    expect(resolved.render).toBe(MessageToast);
    expect(resolved.props).toEqual({ from: "Ana" });
    expect(resolved.duration).toBe("infinite");
  });

  it("throws for a variant __root does not declare", () => {
    expect(() => resolveToast({ variant: "nope", call: {} })).toThrow(/variant "nope"/);
  });
});

describe("rootToastConfig", () => {
  it("evaluates a function config with the theme of the scheme shown now", () => {
    const option: ToastRootOption = ({ theme }) => ({
      style: { backgroundColor: theme?.colorScheme === "dark" ? "#000000" : "#ffffff" },
    });
    expect(rootToastConfig(option, { colorScheme: "light" } as never).style?.backgroundColor).toBe("#ffffff");
    expect(rootToastConfig(option, { colorScheme: "dark" } as never).style?.backgroundColor).toBe("#000000");
    expect(rootToastConfig(undefined, undefined)).toEqual({});
  });
});

describe("usesSnackbar", () => {
  const base = resolveToast({ call: { title: "Hi" } });

  it("takes the Snackbar on Android only for a bottom toast that changes nothing beyond colour", () => {
    const bottom = resolveToast({
      call: { title: "Hi", position: "bottom", style: { backgroundColor: "#222222", actionColor: "#ffcc00" } },
    });
    expect(usesSnackbar(bottom, "android")).toBe(true);
    expect(usesSnackbar(bottom, "ios")).toBe(false);
    expect(usesSnackbar({ ...bottom, action: { label: "Undo", onPress: () => {} } }, "android")).toBe(true);
  });

  it("uses the overlay for top and centre, custom width or radius, blur, icons, descriptions and rendered toasts", () => {
    const bottom = (call: object) => resolveToast({ call: { title: "Hi", position: "bottom", ...call } });
    expect(usesSnackbar(base, "android")).toBe(false);
    expect(usesSnackbar(bottom({ position: "center" }), "android")).toBe(false);
    expect(usesSnackbar(bottom({ width: "fill" }), "android")).toBe(false);
    expect(usesSnackbar(bottom({ style: { borderRadius: 2 } }), "android")).toBe(false);
    expect(usesSnackbar(bottom({ style: { blur: "regular" } }), "android")).toBe(false);
    expect(usesSnackbar(bottom({ icon: "check" }), "android")).toBe(false);
    expect(usesSnackbar(bottom({ description: "More" }), "android")).toBe(false);
    expect(usesSnackbar({ ...bottom({}), render: MessageToast as never }, "android")).toBe(false);
  });
});
