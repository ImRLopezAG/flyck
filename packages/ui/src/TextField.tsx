import { Platform } from "nitro-ui-core";
import type { SharedViewProps } from "nitro-ui-renderer";
import { useCallback, useContext, useLayoutEffect, useRef, type ReactNode, type Ref } from "react";
import type { ControlTextField } from "./specs/Controls.nitro";
import { useControlled, useStableCallback } from "./base/controlled";
import { NativeTextField, useControlTint } from "./base/controls";
import { platformProps } from "./Button";
import { FocusChainContext, type Focusable } from "flyck/kit";
import { InRowContext } from "./rowContext";

/**
 * Whether the text is hidden, and whether it wraps. A secure field is always one line: a
 * multiline input would show the password.
 */
export type TextFieldSecurity =
  | {
      /** Hides the text as it is typed: a secure text field on iOS, a password field on Android. */
      secure: true;
      multiline?: false;
    }
  | {
      secure?: false;
      /**
       * Wraps the text and grows a line at a time, then scrolls inside: up to `maxLines` lines, or
       * without a limit with `true`. The return key adds a line instead of submitting. A `secure`
       * field cannot be multiline.
       */
      multiline?: boolean | { maxLines: number };
    };

/** Props a text field has on both platforms. */
export type TextFieldOptions = TextFieldSecurity & TextFieldBaseOptions;

interface TextFieldBaseOptions {
  /** The text; the field shows what this says. */
  value: string;
  onChangeText?: (text: string) => void;
  /** Called with the text when the keyboard's return key is pressed. */
  onSubmit?: (text: string) => void;
  placeholder?: string;
  disabled?: boolean;
  keyboardType?: "default" | "email" | "number" | "phone" | "url";
  /**
   * The keyboard's return key. `next` keeps the keyboard up and moves focus to the next text
   * field on the screen, in the order the fields appear, after calling `onSubmit`.
   */
  returnKeyType?: "default" | "done" | "next" | "go" | "search" | "send";
  /**
   * What the field holds, so the platform offers the right autofill: saved usernames and
   * passwords, a new strong password, a one-time code from Messages or SMS, a name or a phone
   * number. `off` turns autofill off for the field.
   */
  autoComplete?: "username" | "email" | "password" | "newPassword" | "oneTimeCode" | "name" | "tel" | "off";
  /** Which letters the keyboard capitalizes as you type. */
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
  /** Whether the keyboard corrects spelling; the platform decides when unset. */
  autoCorrect?: boolean;
  /** Shows a button that clears the text while editing; a `secure` field shows its visibility toggle instead on Android. */
  clearButton?: boolean;
  /** The field's label: a floating label on Android, and the leading title of a list row on iOS. */
  label?: string;
  /** An error shown under the field in the error colour; it replaces `helper` while set. */
  error?: string;
  /** Supporting text shown under the field. */
  helper?: string;
  /**
   * Drops the field's own background and outline, for a field inside a container that draws its
   * own, such as a chat composer's capsule. A field in a list row on iOS is borderless already.
   */
  borderless?: boolean;
  /**
   * Starts editing when the field first appears, raising the keyboard, as a new note's title does.
   * It works in a pushed screen and in a sheet, once it has opened.
   */
  autoFocus?: boolean;
  /** The text's size in points at the default text size; it still follows the system text size. */
  fontSize?: number;
  /** The text's weight. */
  fontWeight?: "regular" | "medium" | "semibold" | "bold";
}

/** What a {@link TextField}'s `ref` gets. */
export interface TextFieldHandle {
  /** Starts editing and shows the keyboard; returns whether the field took focus. */
  focus(): boolean;
}

/** Props for a {@link TextField}; `ios` and `android` win over the shared props. */
export type TextFieldProps = Omit<SharedViewProps, "children"> &
  TextFieldOptions & {
    ios?: Partial<TextFieldOptions>;
    android?: Partial<TextFieldOptions>;
    ref?: Ref<TextFieldHandle | null>;
  };

/**
 * Text input: a UITextField, or a UITextView when multiline, on iOS, and a Material outlined
 * text field on Android. Inside a `ListItem` it is borderless on iOS, as fields in Settings are.
 */
export function TextField(props: TextFieldProps): ReactNode {
  const {
    value,
    onChangeText,
    onSubmit,
    placeholder,
    secure,
    disabled,
    keyboardType,
    returnKeyType,
    autoComplete,
    autoCapitalize,
    autoCorrect,
    clearButton,
    multiline,
    label,
    error,
    helper,
    borderless,
    autoFocus,
    fontSize,
    fontWeight,
    ...rest
  } = platformProps(props);
  const wraps = multiline !== undefined && multiline !== false;
  if (secure === true && wraps && process.env.NODE_ENV !== "production") {
    throw new Error(
      "flyck: a TextField cannot be both secure and multiline, because its multiline input would show the text. Drop multiline from the secure field.",
    );
  }
  const inRow = useContext(InRowContext);
  // A field directly in a section is a row of its own, inset as a row's content is. A native
  // control fills its frame, so the inset is a margin.
  const sectionLayout =
    inRow === "section"
      ? Platform.OS === "ios"
        ? { marginHorizontal: 16 }
        : { marginHorizontal: 16, marginVertical: 8 }
      : undefined;
  // The app's own ref still gets the native field; the focus chain keeps a ref of its own.
  const { ref: appRef, ...view } = rest as Omit<typeof rest, "ref"> & { ref?: Ref<ControlTextField | null> };
  const tintColor = useControlTint();
  const chain = useContext(FocusChainContext);
  const controlled = useControlled<ControlTextField, string>(
    value,
    (field, text) => (field.value = text),
    onChangeText,
  );
  const native = controlled.view;
  const self = useRef<Focusable>({ focus: () => native.current?.focus() ?? false });
  useLayoutEffect(() => chain.register(self.current), [chain]);
  const submit = useStableCallback((text: string) => {
    onSubmit?.(text);
    if (returnKeyType === "next") chain.next(self.current);
  });
  const attach = useCallback(
    (field: ControlTextField | null) => {
      native.current = field;
      let cleanup: (() => void) | undefined;
      if (typeof appRef === "function") {
        const returned: unknown = appRef(field);
        if (typeof returned === "function") cleanup = returned as () => void;
      } else if (appRef != null) (appRef as { current: ControlTextField | null }).current = field;
      // With a cleanup returned, React calls it instead of the ref with null.
      return () => {
        native.current = null;
        if (cleanup !== undefined) cleanup();
        else if (typeof appRef === "function") appRef(null);
        else if (appRef != null) (appRef as { current: ControlTextField | null }).current = null;
      };
    },
    [appRef],
  );
  return (
    <NativeTextField
      tintColor={tintColor}
      {...view}
      {...(sectionLayout === undefined
        ? {}
        : { layout: { ...sectionLayout, ...(view as { layout?: object }).layout } })}
      ref={attach as never}
      value={value}
      placeholder={placeholder ?? ""}
      secure={secure === true}
      disabled={disabled === true}
      keyboardType={keyboardType ?? "default"}
      onChangeText={controlled.report}
      returnKeyType={returnKeyType ?? "default"}
      autoComplete={autoComplete ?? ""}
      autoCapitalize={autoCapitalize ?? ""}
      autoCorrect={autoCorrect === undefined ? "" : autoCorrect ? "on" : "off"}
      clearButton={clearButton === true}
      // A secure field stays one masked line, whatever multiline says.
      multiline={wraps && secure !== true}
      maxLines={typeof multiline === "object" && secure !== true ? multiline.maxLines : 0}
      label={label ?? ""}
      error={error ?? ""}
      helper={helper ?? ""}
      borderless={borderless ?? (inRow !== false && Platform.OS === "ios")}
      autoFocus={autoFocus === true}
      fontSize={fontSize ?? 0}
      fontWeight={fontWeight ?? ""}
      onSubmit={submit}
    />
  );
}
