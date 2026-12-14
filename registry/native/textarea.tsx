import { useAccessibility } from "flyck/kit";
import { TextField, type TextFieldProps } from "@flyck/ui";
import { Label } from "./label";
import { InputFrame, Stack } from "./layout";
import { useColors } from "./theme";

export interface TextareaProps extends Pick<
  TextFieldProps,
  "ref" | "value" | "onChangeText" | "placeholder" | "disabled" | "autoFocus" | "autoCorrect" | "autoCapitalize"
> {
  label: string;
  invalid?: boolean;
  maxLines?: number;
}
export function Textarea({ label, invalid, maxLines = 6, ...props }: TextareaProps) {
  const colors = useColors();
  const { screenReader } = useAccessibility();
  if (!Number.isSafeInteger(maxLines) || maxLines < 1) throw new RangeError("Expected a positive line limit");
  return (
    <Stack>
      <Label>{label}</Label>
      <InputFrame
        layout={{ paddingHorizontal: 12, paddingVertical: 6, minHeight: 80, alignItems: "flex-start" }}
        style={{ borderColor: invalid ? colors.destructive : colors.input, opacity: props.disabled ? 0.5 : 1 }}
      >
        <TextField
          {...props}
          fontSize={16}
          borderless
          multiline={{ maxLines }}
          label={screenReader ? label : undefined}
          placeholder={screenReader ? label : (props.placeholder ?? label)}
          layout={{ flex: 1, minWidth: 0 }}
        />
      </InputFrame>
    </Stack>
  );
}
