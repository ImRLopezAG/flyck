import type { SharedViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";
import { NativeTextField, useControlTint } from "./base/controls";
import { platformProps } from "./Button";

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
}

/** Props for a {@link TextField}; `ios` and `android` win over the shared props. */
export type TextFieldProps = Omit<SharedViewProps, "children"> &
  TextFieldOptions & { ios?: Partial<TextFieldOptions>; android?: Partial<TextFieldOptions> };

/** Text input: a UITextField on iOS and a Material outlined text field on Android. */
export function TextField(props: TextFieldProps): ReactNode {
  const { value, onChangeText, onSubmit, placeholder, secure, disabled, keyboardType, ...view } = platformProps(props);
  const tintColor = useControlTint();
  return (
    <NativeTextField
      tintColor={tintColor}
      {...view}
      value={value}
      placeholder={placeholder ?? ""}
      secure={secure === true}
      disabled={disabled === true}
      keyboardType={keyboardType ?? "default"}
      onChangeText={(text) => onChangeText?.(text)}
      onSubmit={(text) => onSubmit?.(text)}
    />
  );
}
