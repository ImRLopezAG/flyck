import { Motion, motionPresets } from "flyck/motion";
import { Children, isValidElement, useRef } from "react";
import type { TextFieldHandle } from "@flyck/ui";
import { useScaledFontSize } from "flyck/kit";
import { Text, type ViewProps } from "nitro-ui-renderer";
import { Stack } from "./layout";
import { FieldContext, Label } from "./label";
import { useColors } from "./theme";

export { Label, Label as FieldLabel };

export function Field({
  children,
  disabled,
  invalid,
  ...props
}: ViewProps & { disabled?: boolean; invalid?: boolean }) {
  const input = useRef<TextFieldHandle | null>(null);
  const nodes = Children.toArray(children);
  function textOf(slot: typeof Label | typeof FieldError) {
    const child = nodes.find((node) => isValidElement(node) && node.type === slot);
    return isValidElement<{ children: string }>(child) ? child.props.children : undefined;
  }
  const error = textOf(FieldError);
  return (
    <FieldContext.Provider
      value={{
        input,
        label: textOf(Label),
        description: textOf(FieldDescription),
        error,
        disabled,
        invalid: invalid ?? !!error,
      }}
    >
      <Stack {...props}>{children}</Stack>
    </FieldContext.Provider>
  );
}

export function FieldDescription({ children }: { children: string }) {
  const scaled = useScaledFontSize();
  return (
    <Text iosRenderer="label" fontSize={scaled(14)} lineHeight={scaled(20)} color={useColors().mutedForeground}>
      {children}
    </Text>
  );
}

export function FieldError({ children }: { children: string }) {
  const scaled = useScaledFontSize();
  const c = useColors();
  return children ? (
    <Motion.View {...motionPresets.fade}>
      <Text iosRenderer="label" fontSize={scaled(14)} lineHeight={scaled(20)} color={c.destructive}>
        {children}
      </Text>
    </Motion.View>
  ) : null;
}
