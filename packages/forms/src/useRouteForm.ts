import {
  evaluate,
  useForm,
  useStore,
  type FormAsyncValidateOrFn,
  type FormOptions,
  type FormValidateOrFn,
  type ReactFormExtendedApi,
} from "@tanstack/react-form";
import { useContext, useEffect, useRef, useState } from "react";
import { ScreenContext } from "flyck/kit";
import { askToLeave, leaveDialog, type LeaveConfirmation } from "./leave";

/** What `useRouteForm` adds to TanStack Form's options. */
export interface RouteFormOptions {
  /**
   * Asks before the screen closes while the form has unsaved changes: on the back button, a back
   * swipe, Android Back, a sheet swipe-down and a router `back`. `true` shows a localized
   * "Discard changes?" dialog; an object changes its texts or replaces it with `confirm`. A
   * successful submit saves the changes, and a router `back` while `onSubmit` runs goes through. The
   * user's own back button or swipe during a submit still asks.
   * A router `back` is asked in every app; the native gestures need the nitro-ui-navigation build
   * that exports `usePreventRemove`.
   */
  preventLeave?: boolean | LeaveConfirmation;
}

/**
 * TanStack Form's `useForm` bound to the route's screen. Takes the same options, such as
 * `defaultValues` (from the route's loader data, say), `validators` and `onSubmit`, plus
 * `preventLeave`, and returns the same form API.
 */
export function useRouteForm<
  TFormData,
  TOnMount extends undefined | FormValidateOrFn<TFormData>,
  TOnChange extends undefined | FormValidateOrFn<TFormData>,
  TOnChangeAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnBlur extends undefined | FormValidateOrFn<TFormData>,
  TOnBlurAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnSubmit extends undefined | FormValidateOrFn<TFormData>,
  TOnSubmitAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnDynamic extends undefined | FormValidateOrFn<TFormData>,
  TOnDynamicAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnServer extends undefined | FormAsyncValidateOrFn<TFormData>,
  TSubmitMeta,
>(
  options: FormOptions<
    TFormData,
    TOnMount,
    TOnChange,
    TOnChangeAsync,
    TOnBlur,
    TOnBlurAsync,
    TOnSubmit,
    TOnSubmitAsync,
    TOnDynamic,
    TOnDynamicAsync,
    TOnServer,
    TSubmitMeta
  > &
    RouteFormOptions,
): ReactFormExtendedApi<
  TFormData,
  TOnMount,
  TOnChange,
  TOnChangeAsync,
  TOnBlur,
  TOnBlurAsync,
  TOnSubmit,
  TOnSubmitAsync,
  TOnDynamic,
  TOnDynamicAsync,
  TOnServer,
  TSubmitMeta
> {
  const { preventLeave, onSubmit, ...formOptions } = options;
  const screen = useContext(ScreenContext);
  if (preventLeave !== undefined && preventLeave !== false && screen === null) {
    throw new Error("useRouteForm with preventLeave must be used inside a flyck screen.");
  }
  const submitting = useRef(false);
  // The values of the last successful submit. Resetting the form instead would let TanStack Form
  // restore the original defaults on the next render.
  const [saved, setSaved] = useState<{ values: TFormData } | undefined>(undefined);
  // The same, set synchronously, so a leave right after a save sees it before the next render.
  const savedNow = useRef<{ values: TFormData } | undefined>(undefined);
  const form = useForm({
    ...formOptions,
    onSubmit:
      onSubmit === undefined
        ? undefined
        : async (props) => {
            submitting.current = true;
            try {
              await onSubmit(props);
              // The submitted values are now the saved ones, so leaving no longer asks.
              savedNow.current = { values: props.value };
              setSaved(savedNow.current);
            } finally {
              submitting.current = false;
            }
          },
  } as typeof options);
  const dirty = useStore(form.store, (state) =>
    saved === undefined ? !state.isDefaultValue : !evaluate(state.values, saved.values),
  );
  const confirmation = preventLeave === true ? {} : preventLeave === false ? undefined : preventLeave;
  const latest = useRef(confirmation);
  latest.current = confirmation;
  const prevent = confirmation !== undefined && dirty;
  useEffect(() => {
    if (screen === null) return undefined;
    return screen.register({
      prevent,
      onPreventRemove: ({ proceed, byRouter }) =>
        askToLeave({
          submitting: () => submitting.current,
          dirty: () => {
            const state = form.store.state;
            const last = savedNow.current;
            return last === undefined ? !state.isDefaultValue : !evaluate(state.values, last.values);
          },
          byRouter,
          confirm: leaveDialog(latest.current ?? {}),
          proceed,
        }),
    });
  }, [screen, prevent, form]);
  return form;
}
