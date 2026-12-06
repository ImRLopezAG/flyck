import { Platform } from "nitro-ui-core";
import { processColor, renderRoot, ViewController, type ColorValue } from "nitro-ui-renderer";
import { loadHybrid } from "../../native/hybrid";
import type { ToastOverlay } from "../../specs/ToastOverlay.nitro";
import { setToastPresenter, toastQueue } from "./index";
import { BUILT_IN_TOAST, usesSnackbar, type ResolvedToast, type ToastPosition } from "./resolve";
import { ToastStack } from "./ToastHost";

const POSITIONS: readonly ToastPosition[] = ["top", "center", "bottom"];

const color = (value: ResolvedToast["style"]["backgroundColor"]) =>
  value === undefined ? undefined : (processColor(value) as number);

/**
 * Renders toasts in nitro-router's overlay: one React root per position in a native window above
 * every navigator, modal and sheet, created when a toast first shows there. Toasts the Snackbar can
 * show go to it on Android. Every shown toast plays its haptic and is announced. Returns false
 * when the native module is missing, so toasts are off.
 */
export function mountToastOverlay(options: { reduceMotion: () => boolean }): boolean {
  const native = loadHybrid<ToastOverlay>("ToastOverlay", (error) => {
    if (process.env.NODE_ENV !== "production") {
      console.warn("nitro-router: the native module is missing, so toasts are off. Run nitro-ui prepare.", error);
    }
  });
  if (native === undefined) return false;
  const roots = new Map<ToastPosition, ViewController>();
  const showing = new Set<ToastPosition>();

  const sync = () => {
    const used = new Set(toastQueue.visible().map((entry) => entry.toast.position));
    for (const position of POSITIONS) {
      if (used.has(position) && !showing.has(position)) {
        let controller = roots.get(position);
        if (controller === undefined) {
          controller = new ViewController();
          renderRoot(
            <ToastStack
              position={position}
              fillsScreen={native.fillsScreen}
              reduceMotion={options.reduceMotion()}
              onHeight={(height) => native.setContentHeight(position, height)}
              bottomObstruction={() => native.bottomObstruction()}
            />,
            controller,
          );
          roots.set(position, controller);
        }
        native.show(position, controller);
        showing.add(position);
      } else if (!used.has(position) && showing.has(position)) {
        native.hide(position);
        showing.delete(position);
      }
    }
  };
  toastQueue.subscribe(sync);

  const appColor = (key: "backgroundColor" | "textColor" | "actionColor", value: ColorValue | undefined) =>
    value === undefined || value === BUILT_IN_TOAST.style[key] ? {} : { [key]: color(value) };

  setToastPresenter({
    snackbar(toast, onDismissed) {
      if (!usesSnackbar(toast, Platform.OS)) return undefined;
      const handle = native.showSnackbar(
        {
          text: toast.title ?? "",
          ...(toast.action === undefined ? {} : { actionLabel: toast.action.label }),
          durationMs: toast.duration === "infinite" ? -1 : toast.duration,
          // The built-in colours stand for Material's own: the seeded inverse surface, its text and
          // the inverse primary for the action, which flip in dark. Only an app's colour is sent.
          ...appColor("backgroundColor", toast.style.backgroundColor),
          ...appColor("textColor", toast.style.textColor),
          ...appColor("actionColor", toast.style.actionColor),
        },
        () => toast.action?.onPress(),
        onDismissed,
      );
      return handle === undefined ? undefined : () => handle.dismiss();
    },
    shown(toast) {
      if (toast.haptic !== undefined) native.playHaptic(toast.haptic);
      const text = [toast.title, toast.description].filter(Boolean).join(". ");
      if (text !== "") native.announce(text);
    },
  });
  return true;
}
