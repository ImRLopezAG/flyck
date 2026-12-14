import { TextField, type TextFieldProps } from "@flyck/ui";
import { useAccessibility, useScaledFontSize } from "flyck/kit";
import { Text } from "nitro-ui-renderer";
import { Button } from "./button";
import { Label } from "./label";
import { InputFrame, Stack } from "./layout";
import { useColors } from "./theme";

export interface InputGroupProps extends Pick<
  TextFieldProps,
  | "ref"
  | "value"
  | "placeholder"
  | "disabled"
  | "autoFocus"
  | "keyboardType"
  | "autoComplete"
  | "autoCapitalize"
  | "autoCorrect"
  | "onSubmit"
  | "secure"
> {
  label: string;
  onChangeText: (value: string) => void;
  invalid?: boolean;
  prefix?: string;
  suffix?: string;
  clearable?: boolean;
}
export function InputGroup({ label, invalid, prefix, suffix, clearable, ...props }: InputGroupProps) {
  const colors = useColors();
  const { screenReader } = useAccessibility();
  const scaled = useScaledFontSize();
  const addon = (text?: string) =>
    text ? (
      <Text iosRenderer="label" fontSize={scaled(14)} color={colors.mutedForeground}>
        {text}
      </Text>
    ) : null;
  return (
    <Stack>
      <Label>{label}</Label>
      <InputFrame
        layout={{ paddingHorizontal: 12, minHeight: 44, gap: 8 }}
        style={{ borderColor: invalid ? colors.destructive : colors.input, opacity: props.disabled ? 0.5 : 1 }}
      >
        {addon(prefix)}
        <TextField
          {...props}
          borderless
          fontSize={16}
          label={screenReader ? label : undefined}
          placeholder={screenReader ? label : (props.placeholder ?? label)}
          layout={{ flex: 1, minWidth: 0 }}
        />
        {addon(suffix)}
        {clearable && props.value.length > 0 && (
          <Button
            size="icon-sm"
            variant="ghost"
            disabled={props.disabled}
            accessibilityLabel={"Clear " + label}
            onPress={() => props.onChangeText("")}
          >
            ×
          </Button>
        )}
      </InputFrame>
    </Stack>
  );
}
