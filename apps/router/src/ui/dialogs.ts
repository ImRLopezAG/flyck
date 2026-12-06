import { processColor } from "nitro-ui-renderer";
import type { ControlDialogs } from "../specs/Controls.nitro";
import { loadHybrid } from "../native/hybrid";
import { controlPalette, getTheme } from "../theme/useTheme";

/** One button of an {@link Alert} or {@link ActionSheet}. */
export interface DialogAction {
  title: string;
  /** `destructive` draws it in the error colour; `cancel` is the platform's dismiss action. */
  role?: "normal" | "destructive" | "cancel";
  /** Called when this action is picked, before the promise resolves. */
  onPress?: () => void;
}

/** What an {@link Alert} or {@link ActionSheet} shows. */
export interface DialogOptions<Action extends DialogAction = DialogAction> {
  title?: string;
  message?: string;
  /** Defaults to a single OK. */
  actions?: readonly Action[];
}

let native: ControlDialogs | undefined;

function show<Action extends DialogAction>(style: string, options: DialogOptions<Action>): Promise<Action | null> {
  native ??= loadHybrid<ControlDialogs>("ControlDialogs");
  const actions = options.actions ?? [];
  if (native === undefined) return Promise.reject(new Error("nitro-router: the native module is missing."));
  const primary = getTheme()?.colors.primary;
  const dialogs = native;
  return new Promise((resolve) => {
    dialogs.show(
      style,
      options.title ?? "",
      options.message ?? "",
      actions.map(({ title, role }) => ({ title, role: role ?? "normal" })),
      // The controls' tint: on Android, the seeded scheme's primary for the scheme shown.
      primary === undefined ? -1 : (controlPalette()?.primary ?? processColor(primary)),
      (index) => {
        const action = actions[index] ?? null;
        // A throwing `onPress` still settles the promise; the throw goes on to the native caller.
        try {
          action?.onPress?.();
        } finally {
          resolve(action);
        }
      },
    );
  });
}

/**
 * A native alert: a UIAlertController alert on iOS and a Material AlertDialog on Android.
 * `Alert.show` resolves with the chosen action, or null when it is dismissed without one.
 */
export const Alert = {
  show: <Action extends DialogAction>(options: DialogOptions<Action>) => show("alert", options),
};

/**
 * A list of actions: a UIAlertController action sheet on iOS (SwiftUI's ConfirmationDialog) and a
 * Material dialog listing the actions on Android. `ActionSheet.show` resolves with the chosen
 * action, or null when it is dismissed without one.
 */
export const ActionSheet = {
  show: <Action extends DialogAction>(options: DialogOptions<Action>) => show("actionSheet", options),
};

/** {@link Alert} under its Compose name. */
export const AlertDialog = Alert;
/** {@link ActionSheet} under SwiftUI's name. */
export const ConfirmationDialog = ActionSheet;
