import { Button } from "./button";
import { useColors } from "./theme";

export interface ToggleProps {
  label: string;
  pressed: boolean;
  disabled?: boolean;
  variant?: "default" | "outline";
  onPressedChange: (pressed: boolean) => void;
}
export function Toggle({ label, pressed, disabled, variant, onPressedChange }: ToggleProps) {
  const colors = useColors();
  // Button reports selection separately from its transient touch feedback.
  return (
    <Button
      variant={variant === "outline" ? "outline" : "ghost"}
      selected={pressed}
      disabled={disabled}
      onPress={() => onPressedChange(!pressed)}
      color={pressed ? colors.accentForeground : colors.foreground}
      style={pressed ? { background: colors.accent } : undefined}
    >
      {label}
    </Button>
  );
}
