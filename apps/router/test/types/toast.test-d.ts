import { describe, test } from "vite-plus/test";
import { createRootRoute } from "../../src/index";
import { toast, type ToastRenderProps } from "../../src/ui/toast/index";

function MessageToast(_props: { from: string; count?: number } & ToastRenderProps) {
  return null;
}

// What the generated route tree registers: `__root`'s route, whose `toast` names the variants.
const toastRoot = createRootRoute({
  toast: ({ theme }) => ({
    position: "top",
    style: { backgroundColor: theme?.colorScheme === "dark" ? "#000000" : "#ffffff" },
    variants: { message: { render: MessageToast }, urgent: { haptic: "error" } },
  }),
});

declare module "../../src/index" {
  interface Register {
    toastRoot: typeof toastRoot;
  }
}

// The registered router (route-api.test-d.ts) has /notes and /notes/$id.
describe("toast", () => {
  test("toast.variant takes a render variant's props, typed from __root's config", () => {
    void toast.variant("message", { from: "Ana" });
    void toast.variant("message", { from: "Ana", count: 2 });
    // @ts-expect-error `from` is required by MessageToast
    void toast.variant("message", {});
    // @ts-expect-error `fro` is not a MessageToast prop
    void toast.variant("message", { fro: "Ana" });
    void toast.variant("urgent", { title: "Disk full" });
    // @ts-expect-error `nope` is not a variant in __root's config
    void toast.variant("nope", {});
  });

  test("a toast's target is typed like a Link", () => {
    void toast({ title: "Note saved", to: "/notes/$id", params: { id: "42" } });
    // @ts-expect-error params are required for /notes/$id
    void toast({ title: "Note saved", to: "/notes/$id" });
    // @ts-expect-error /nope is not a route
    void toast({ title: "Nope", to: "/nope" });
  });

  test("named variants, styling props and custom toasts", () => {
    void toast.success("Saved");
    void toast.error({ title: "Failed", description: "Try again", duration: "infinite" });
    void toast.warning({ title: "Low battery", position: "bottom", style: { blur: "regular", borderRadius: 4 } });
    // @ts-expect-error positions are top, bottom and center
    void toast({ title: "Left", position: "left" });
    // @ts-expect-error haptics are success, warning and error
    void toast({ title: "Buzz", haptic: "heavy" });
    void toast.custom(({ dismiss }) => (dismiss(), null), { position: "center", duration: 2000 });
  });

  test("router.navigate takes a toast", () => {
    const router = undefined as unknown as import("../../src/index").RegisteredRouter;
    void router.navigate({
      to: "/notes",
      toast: { title: "Note deleted", action: { label: "Undo", onPress: () => {} } },
    });
  });
});
