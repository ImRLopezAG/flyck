import "../../../test/register";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createRouter } from "../../router/createRouter";
import { createRootRoute, createRoute } from "../../router/route";
import { defineTheme, type ColorScheme } from "../../theme/defineTheme";
import { registerTheme, type ThemeHost } from "../../theme/useTheme";
import { setToastPresenter, toast, toastQueue } from "./index";
import type { ResolvedToast, ToastRootOption } from "../../toast/resolve";

const visible = () => toastQueue.visible().map((entry) => entry.toast);
const MessageToast = (_props: { from: string; dismiss: () => void }) => null;

function clear() {
  for (const entry of [...toastQueue.visible()]) toastQueue.dismiss(entry.id);
}

/** `__root` → `_tabs` → Notes (`/notes`, `/notes/$id`) and Chats (`/chats`, `/chats/$id`) tabs. */
function app(rootToast?: ToastRootOption, chatToast?: object) {
  const root = createRootRoute({ toast: rootToast } as never);
  const tabs = createRoute({ getParentRoute: () => root, id: "_tabs", navigator: "tabs" } as never);
  const notesTab = createRoute({ getParentRoute: () => tabs, path: "notes" } as never);
  const notes = createRoute({ getParentRoute: () => notesTab, path: "/" } as never);
  const note = createRoute({ getParentRoute: () => notesTab, path: "$id" } as never);
  const chatsTab = createRoute({ getParentRoute: () => tabs, path: "chats" } as never);
  const chats = createRoute({ getParentRoute: () => chatsTab, path: "/" } as never);
  const chat = createRoute({ getParentRoute: () => chatsTab, path: "$id", toast: chatToast } as never);
  const routeTree = root.addChildren([
    tabs.addChildren([notesTab.addChildren([notes, note]), chatsTab.addChildren([chats, chat])]),
  ]);
  return createRouter({ routeTree, initialHref: "/notes" } as never);
}

beforeEach(() => {
  clear();
  setToastPresenter({});
});
afterEach(clear);

describe("toast with the router", () => {
  it("navigate's toast shows once the navigation lands, stays across a tab switch, and its action fires", async () => {
    const router = app();
    await router.navigate({ to: "/notes/$id", params: { id: "42" } } as never);
    const onPress = vi.fn();
    let shownDuringNavigation: number | undefined;
    const unsubscribe = router.subscribe("onResolved", () => (shownDuringNavigation = visible().length));
    await router.navigate({
      to: "/notes",
      toast: { title: "Note deleted", action: { label: "Undo", onPress } },
    } as never);
    unsubscribe();
    expect(shownDuringNavigation).toBe(0);
    expect(visible().map((shown) => shown.title)).toEqual(["Note deleted"]);
    await router.navigate({ to: "/chats" } as never);
    expect(visible().map((shown) => shown.title)).toEqual(["Note deleted"]);
    visible()[0]!.action!.onPress();
    expect(onPress).toHaveBeenCalledOnce();
  });

  it("the nearest route's toast overrides __root's, and success keeps its icon and haptic", async () => {
    const router = app(() => ({ position: "top", variants: { message: { render: MessageToast } } }), {
      position: "bottom",
    });
    await router.navigate({ to: "/chats/$id", params: { id: "7" } } as never);
    toast.success("Saved");
    await router.navigate({ to: "/notes" } as never);
    toast.success("Saved again");
    const [onChat, onNotes] = visible();
    expect(onChat).toMatchObject({ position: "bottom", haptic: "success" });
    expect(onChat!.icon).toBeDefined();
    expect(onNotes!.position).toBe("top");
  });

  it("toast.variant renders __root's component with the call's props", async () => {
    app(() => ({ variants: { message: { render: MessageToast } } }));
    (toast.variant as (name: string, props: object) => string)("message", { from: "Ana" });
    expect(visible()[0]).toMatchObject({ render: MessageToast, props: { from: "Ana" } });
  });

  it("a tap target becomes the toast's href", async () => {
    app();
    toast({ title: "Open note", to: "/notes/$id", params: { id: "42" } } as never);
    expect(visible()[0]!.href).toBe("/notes/42");
  });

  it("toast.custom renders a tree whose dismiss closes it", () => {
    app();
    let dismiss: (() => void) | undefined;
    toast.custom(
      (props) => {
        dismiss = props.dismiss;
        return null;
      },
      { duration: "infinite" },
    );
    const shown = visible()[0]!;
    (shown.render as (props: object) => unknown)({ dismiss: () => toast.dismiss(toastQueue.visible()[0]!.id) });
    dismiss!();
    expect(visible()).toEqual([]);
  });

  it("a fourth toast waits with __root's maxVisible of 3", () => {
    app({ maxVisible: 3, duration: "infinite" });
    for (const title of ["1", "2", "3", "4"]) toast({ title } as never);
    expect(visible().map((shown) => shown.title)).toEqual(["1", "2", "3"]);
    toast.dismiss(toastQueue.visible()[0]!.id);
    expect(visible().map((shown) => shown.title)).toEqual(["2", "3", "4"]);
  });

  it("re-evaluates __root's config for each toast, so a switch to dark restyles the next one", () => {
    let scheme: ColorScheme = "light";
    const host: ThemeHost = {
      systemColors: (names) => names.map(() => -1),
      storedColorScheme: () => "system",
      storeColorScheme: () => {},
      setAppearance: () => {},
      colorScheme: () => scheme,
      subscribe: () => () => {},
      isCssColor: (value) => value.startsWith("#"),
    };
    const colors = {
      primary: "#007aff",
      background: "#ffffff",
      card: "#f2f2f7",
      text: "#000000",
      border: "#c6c6c8",
      notification: "#ff3b30",
    };
    registerTheme(defineTheme({ light: colors, dark: { ...colors, card: "#1c1c1e" } }), "ios", host);
    try {
      app(({ theme }) => ({ style: { backgroundColor: theme!.colors.card } }));
      toast({ title: "Light" } as never);
      scheme = "dark";
      toast({ title: "Dark" } as never);
      expect(visible().map((shown) => shown.style.backgroundColor)).toEqual(["#f2f2f7", "#1c1c1e"]);
    } finally {
      registerTheme(undefined, "ios", host);
    }
  });

  it("hands a toast the Snackbar can show to the presenter, and announces every shown toast", () => {
    app();
    const snackbars: ResolvedToast[] = [];
    const shown: string[] = [];
    setToastPresenter({
      snackbar: (resolved) => (resolved.position === "bottom" ? (snackbars.push(resolved), () => {}) : undefined),
      shown: (resolved) => shown.push(resolved.title!),
    });
    toast({ title: "Bottom", position: "bottom" } as never);
    toast({ title: "Top" } as never);
    expect(snackbars.map((resolved) => resolved.title)).toEqual(["Bottom"]);
    expect(visible().map((resolved) => resolved.title)).toEqual(["Top"]);
    expect(shown).toEqual(["Bottom", "Top"]);
  });

  it("forgets a Snackbar once the native side dismisses it, however it went", () => {
    app();
    const closers: (() => void)[] = [];
    const nativeDismiss = vi.fn();
    setToastPresenter({
      snackbar: (_resolved, onDismissed) => {
        closers.push(onDismissed);
        return nativeDismiss;
      },
    });
    const timedOut = toast({ title: "Saved", position: "bottom" } as never);
    const open = toast({ title: "Undo", position: "bottom" } as never);
    closers[0]!();
    toast.dismiss(timedOut);
    expect(nativeDismiss).not.toHaveBeenCalled();
    toast.dismiss(open);
    expect(nativeDismiss).toHaveBeenCalledTimes(1);
    closers[1]!();
    toast.dismiss(open);
    expect(nativeDismiss).toHaveBeenCalledTimes(1);
  });
});
