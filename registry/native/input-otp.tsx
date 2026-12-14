import { View } from "nitro-ui-renderer";
import { Input } from "./input";
import { Label } from "./label";
import { Row, Stack } from "./layout";
import { useColors } from "./theme";

export interface InputOTPProps {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  maxLength?: number;
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
}

// A single native editor owns paste, selection and autofill. Slots only indicate occupancy.
export function InputOTP({ label, value, onChangeText, maxLength = 6, disabled, invalid, autoFocus }: InputOTPProps) {
  const colors = useColors();
  if (!Number.isInteger(maxLength) || maxLength < 1 || maxLength > 12)
    throw new RangeError("Expected 1–12 code digits");
  const digits = (text: string) => text.replace(/\D/g, "").slice(0, maxLength);
  const code = digits(value);
  return (
    <Stack>
      <Label>{label}</Label>
      <Input
        accessibilityLabel={label}
        value={code}
        autoFocus={autoFocus}
        placeholder={label}
        disabled={disabled}
        invalid={invalid}
        keyboardType="number"
        autoComplete="oneTimeCode"
        autoCorrect={false}
        onChangeText={(next) => {
          if (!disabled) onChangeText(digits(next));
        }}
      />
      <Row isUserInteractionEnabled={false}>
        {Array.from({ length: maxLength }, (_, index) => (
          <View
            key={index}
            layout={{ flex: 1, height: 4 }}
            style={{ cornerRadius: 2, background: index < code.length ? colors.primary : colors.muted }}
          />
        ))}
      </Row>
    </Stack>
  );
}
