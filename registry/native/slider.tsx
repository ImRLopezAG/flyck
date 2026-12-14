import { Slider as NativeSlider } from "@flyck/ui";
import { Label } from "./label";
import { Stack } from "./layout";

export interface SliderProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  onValueChange: (value: number) => void;
}

export function Slider({ label, value, min = 0, max = 100, step, disabled, onValueChange }: SliderProps) {
  if (![value, min, max, max - min].every(Number.isFinite) || min >= max)
    throw new RangeError("Expected finite slider values and min < max");
  // Material Slider requires an integral number of steps.
  if (step !== undefined) {
    const count = (max - min) / step;
    if (step <= 0 || !Number.isFinite(count) || Math.round(count) < 1 || Math.abs(count - Math.round(count)) > 1e-7)
      throw new RangeError("Slider step must divide the range");
  }
  function snap(input: number) {
    const bounded = Math.max(min, Math.min(max, input));
    if (!step) return bounded;
    return Math.max(min, Math.min(max, Number((min + Math.round((bounded - min) / step) * step).toPrecision(14))));
  }
  const current = snap(value);
  return (
    <Stack>
      <Label>{label + " · " + current}</Label>
      <NativeSlider
        layout={{ minHeight: 44 }}
        value={current}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(next) => {
          if (!disabled && Number.isFinite(next) && current !== snap(next)) onValueChange(snap(next));
        }}
      />
    </Stack>
  );
}
