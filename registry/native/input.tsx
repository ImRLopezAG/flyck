import { Motion } from "flyck/motion";
import { useCallback, useContext, useState } from "react";
import { TextField, useAdaptiveLayout, type TextFieldHandle, type TextFieldProps } from "@flyck/ui";
import { useAccessibility } from "flyck/kit";
import type { ViewProps } from "nitro-ui-renderer";
import { InputFrame } from "./layout";
import { FieldContext } from "./label";
import { useColors } from "./theme";

export interface InputProps
  extends
    Pick<
      TextFieldProps,
      | "onChangeText"
      | "onSubmit"
      | "ref"
      | "keyboardType"
      | "returnKeyType"
      | "autoComplete"
      | "autoCapitalize"
      | "autoCorrect"
      | "clearButton"
      | "autoFocus"
      | "secure"
      | "fontSize"
      | "fontWeight"
    >,
    Pick<ViewProps, "layout" | "style"> {
  value?: string;
  defaultValue?: string;
  accessibilityLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  /** Set from the app's focus owner. TextField exposes focus(), but no blur event. */
  focused?: boolean;
}

export function Input({
  value,
  defaultValue = "",
  onChangeText,
  accessibilityLabel,
  placeholder,
  disabled,
  invalid,
  focused,
  layout,
  style,
  ref,
  ...props
}: InputProps) {
  const c = useColors();
  const field = useContext(FieldContext);
  const [local, setLocal] = useState(defaultValue);
  const { width } = useAdaptiveLayout();
  const { screenReader } = useAccessibility();
  const inactive = disabled ?? field?.disabled;
  const error = invalid ?? field?.invalid;
  const name = [accessibilityLabel ?? field?.label, field?.error ?? field?.description].filter(Boolean).join(", ");
  const input = field?.input;
  const attach = useCallback(
    (node: TextFieldHandle | null) => {
      if (input) input.current = node;
      if (typeof ref === "function") {
        const cleanup = ref(node);
        if (cleanup)
          return () => {
            if (input) input.current = null;
            cleanup();
          };
      } else if (ref) ref.current = node;
    },
    [input, ref],
  );

  // iOS reserves 44pt for a native editable line. Inset the outline without clipping the caret.
  return (
    <Motion.View
      animate={{ opacity: inactive ? 0.5 : 1 }}
      transition={{ duration: 0.12 }}
      layout={{ minWidth: 0, minHeight: 44, justifyContent: "center", paddingHorizontal: 12, ...layout }}
    >
      <InputFrame
        isUserInteractionEnabled={false}
        layout={{ position: "absolute", left: 0, right: 0, top: 4, bottom: 4 }}
        style={{
          background: c.dark ? "#ffffff0b" : "#00000000",
          borderColor: error ? c.destructive : focused ? c.ring : c.input,
          boxShadow: focused
            ? [
                {
                  offsetX: 0,
                  offsetY: 0,
                  spreadDistance: 3,
                  color: error ? c.destructive + (c.dark ? "66" : "33") : c.ring + "80",
                },
              ]
            : [{ offsetX: 0, offsetY: 1, blurRadius: 2, color: "#0000000d" }],
          ...style,
        }}
      />
      <TextField
        borderless
        fontSize={width >= 768 ? 14 : 16}
        {...props}
        ref={attach}
        disabled={inactive}
        label={screenReader ? name : undefined}
        placeholder={screenReader && name ? name : placeholder}
        value={value ?? local}
        onChangeText={(next) => {
          if (value === undefined) setLocal(next);
          onChangeText?.(next);
        }}
      />
    </Motion.View>
  );
}
