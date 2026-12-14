import { Label } from "./label";
import { Stack, Row } from "./layout";
import { Toggle } from "./toggle";

export type ToggleGroupProps = {
  label: string;
  options: readonly { label: string; value: string; disabled?: boolean }[];
  disabled?: boolean;
  variant?: "default" | "outline";
} & (
  | { type: "single"; value: string | null; onValueChange: (value: string | null) => void }
  | { type: "multiple"; value: readonly string[]; onValueChange: (value: string[]) => void }
);
export function ToggleGroup(props: ToggleGroupProps) {
  return (
    <Stack>
      <Label>{props.label}</Label>
      <Row layout={{ gap: 2, flexWrap: "wrap" }}>
        {props.options.map(({ value, label, disabled }) => (
          <Toggle
            key={value}
            label={label}
            disabled={props.disabled || disabled}
            variant={props.variant}
            pressed={props.type === "single" ? props.value === value : props.value.includes(value)}
            onPressedChange={(pressed) => {
              if (props.type === "single") props.onValueChange(pressed ? value : null);
              else
                props.onValueChange(pressed ? [...props.value, value] : props.value.filter((item) => item !== value));
            }}
          />
        ))}
      </Row>
    </Stack>
  );
}
