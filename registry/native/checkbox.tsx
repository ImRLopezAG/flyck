import { Checkbox as NativeCheckbox } from "@flyck/ui";
import { Button } from "./button";

export interface CheckboxProps {
  label: string;
  checked: boolean | "indeterminate";
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}
export function Checkbox({ label, checked, disabled, onCheckedChange }: CheckboxProps) {
  // The native checkbox only exposes booleans. Avoid announcing a mixed row as unchecked.
  if (checked === "indeterminate")
    return (
      <Button
        variant="outline"
        disabled={disabled}
        accessibilityLabel={label + ", Partially checked"}
        onPress={() => onCheckedChange(true)}
      >
        {"− " + label}
      </Button>
    );
  return (
    <NativeCheckbox
      label={label}
      checked={checked}
      disabled={disabled}
      layout={{ minHeight: 44 }}
      onChange={(next) => {
        if (!disabled) onCheckedChange(next);
      }}
    />
  );
}
