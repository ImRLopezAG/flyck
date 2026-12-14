import { Picker } from "@flyck/ui";
import { useAccessibility } from "flyck/kit";
import { Label } from "./label";
import { Stack } from "./layout";

export interface NativeSelectProps {
  label: string;
  options: readonly { label: string; value: string }[];
  value: string;
  onValueChange: (value: string) => void;
  disabled?: boolean;
}

export function NativeSelect({ label, options, value, onValueChange, disabled }: NativeSelectProps) {
  const { screenReader } = useAccessibility();
  const selectedIndex = options.findIndex((item) => item.value === value);
  if (selectedIndex < 0) throw new RangeError("NativeSelect requires a value from options");
  return (
    <Stack>
      <Label>{label}</Label>
      <Picker
        title={label}
        android={{ title: screenReader ? label : "" }}
        options={options.map((item) => item.label)}
        selectedIndex={selectedIndex}
        disabled={disabled}
        layout={{ minHeight: 44 }}
        onChange={(index) => {
          const item = options[index];
          if (!disabled && item && item.value !== value) onValueChange(item.value);
        }}
      />
    </Stack>
  );
}
