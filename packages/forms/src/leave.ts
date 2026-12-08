import { extensionRegistry, getTranslator } from "flyck/kit";

/** One button of the native alert `@flyck/ui` shows. */
interface DialogAction {
  title: string;
  role?: "normal" | "destructive" | "cancel";
}

/** What the native alert shows. */
interface DialogOptions {
  title?: string;
  message?: string;
  actions?: readonly DialogAction[];
}

/**
 * What `preventLeave` asks before a form with unsaved changes closes. The texts default to
 * localized "Discard changes?", "Keep editing" and "Discard"; `confirm` replaces the dialog.
 */
export interface LeaveConfirmation {
  title?: string;
  message?: string;
  /** The button that keeps editing. */
  keepEditing?: string;
  /** The button that discards the changes and leaves. */
  discard?: string;
  /** Asks in the app's own way; resolve `true` to discard and leave. */
  confirm?: () => boolean | Promise<boolean>;
}

type ShowAlert = (options: DialogOptions) => Promise<DialogAction | null>;

/** `@flyck/ui`'s native alert, which its registration provides. */
const showAlert: ShowAlert = (options) => {
  const alert = extensionRegistry.service<ShowAlert>("alert");
  if (alert === undefined)
    return Promise.reject(new Error("flyck: the leave dialog needs @flyck/ui. Run flyck add ui."));
  return alert(options);
};

/** Asks the user whether to discard the form's changes; resolves `true` to leave. */
export function leaveDialog(options: LeaveConfirmation, show: ShowAlert = showAlert): () => Promise<boolean> {
  return async () => {
    if (options.confirm !== undefined) return options.confirm();
    const t = getTranslator();
    const discard: DialogAction = { title: options.discard ?? t("Discard"), role: "destructive" };
    const picked = await show({
      title: options.title ?? t("Discard changes?"),
      message: options.message ?? t("Your changes will be lost."),
      actions: [{ title: options.keepEditing ?? t("Keep editing"), role: "cancel" }, discard],
    });
    return picked === discard;
  };
}

/**
 * Handles one blocked attempt to leave: a router navigation made while the form submits, such as
 * `onSubmit` going back, leaves at once; a user's back button, swipe or Back, even during a
 * submit, goes only if the user confirms.
 */
export function askToLeave(options: {
  submitting: () => boolean;
  /**
   * Whether the form has unsaved changes right now. The screen's `prevent` flag follows a render,
   * so just after a save it can still be set; a clean form then leaves without asking.
   */
  dirty?: () => boolean;
  /** Whether the router started the attempt, rather than a gesture or button of the user's. */
  byRouter: boolean;
  confirm: () => Promise<boolean>;
  proceed: () => void;
}) {
  if ((options.byRouter && options.submitting()) || options.dirty?.() === false) {
    options.proceed();
    return;
  }
  options.confirm().then(
    (leave) => {
      if (leave) options.proceed();
    },
    (error: unknown) => console.error("flyck: asking to discard the form's changes failed.", error),
  );
}
