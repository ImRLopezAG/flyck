import { RadioGroup as NativeRadioGroup } from "@flyck/ui";
import { useColors } from "./theme";
import { Stack } from "./layout";

export interface RadioGroupProps {
  label: string;
  /** Labels must also be unique as the platform keys rows by label. */
  options: readonly { label: string; value: string }[];
  value: string | null;
  onValueChange: (value: string) => void;
  disabled?: boolean;
}
export function RadioGroup({ label, options, value, onValueChange, disabled }: RadioGroupProps) {
  const colors = useColors();
  return (
    <Stack layout={{ padding: 8, borderWidth: 1 }} style={{ borderColor: colors.border, cornerRadius: 8 }}>
      <NativeRadioGroup
        title={label}
        options={options.map((item) => item.label)}
        selectedIndex={options.findIndex((item) => item.value === value)}
        disabled={disabled}
        onChange={(index) => {
          const item = options[index];
          if (!disabled && item && item.value !== value) onValueChange(item.value);
        }}
      />
    </Stack>
  );
}
