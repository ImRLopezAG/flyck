import type { SharedViewProps } from "nitro-ui-renderer";
import { useContext, useLayoutEffect, useRef, type ReactNode } from "react";
import type { ControlTextField } from "../specs/Controls.nitro";
import { NativeTextField, useControlTint } from "./base/controls";
import { platformProps } from "./Button";
import { FocusChainContext, type Focusable } from "./focusChain";

/** Props a text field has on both platforms. */
export interface TextFieldOptions {
  /** The text; the field shows what this says. */
  value: string;
  onChangeText?: (text: string) => void;
  /** Called with the text when the keyboard's return key is pressed. */
  onSubmit?: (text: string) => void;
  placeholder?: string;
  /** Hides the text as it is typed: SwiftUI's SecureField, a password field on Android. */
  secure?: boolean;
  disabled?: boolean;
  keyboardType?: "default" | "email" | "number" | "phone" | "url";
  /**
   * The keyboard's return key. `next` keeps the keyboard up and moves focus to the next text
   * field on the screen, in the order the fields appear, after calling `onSubmit`.
   */
  returnKeyType?: "default" | "done" | "next" | "go" | "search" | "send";
}

/** Props for a {@link TextField}; `ios` and `android` win over the shared props. */
export type TextFieldProps = Omit<SharedViewProps, "children"> &
  TextFieldOptions & { ios?: Partial<TextFieldOptions>; android?: Partial<TextFieldOptions> };

/** Text input: a UITextField on iOS and a Material outlined text field on Android. */
export function TextField(props: TextFieldProps): ReactNode {
  const { value, onChangeText, onSubmit, placeholder, secure, disabled, keyboardType, returnKeyType, ...view } =
    platformProps(props);
  const tintColor = useControlTint();
  const chain = useContext(FocusChainContext);
  const native = useRef<ControlTextField | null>(null);
  const self = useRef<Focusable>({ focus: () => native.current?.focus() ?? false });
  useLayoutEffect(() => chain.register(self.current), [chain]);
  return (
    <NativeTextField
      tintColor={tintColor}
      {...view}
      ref={native as never}
      value={value}
      placeholder={placeholder ?? ""}
      secure={secure === true}
      disabled={disabled === true}
      keyboardType={keyboardType ?? "default"}
      onChangeText={(text) => onChangeText?.(text)}
      returnKeyType={returnKeyType ?? "default"}
      onSubmit={(text) => {
        onSubmit?.(text);
        if (returnKeyType === "next") chain.next(self.current);
      }}
    />
  );
}
