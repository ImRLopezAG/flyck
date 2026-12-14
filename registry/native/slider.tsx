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
  // Android and iOS store native bounds as floats. Keep large offsets and
  // fractional steps in JS so distinct endpoints cannot collapse on the host.
  const range = max - min;
  const ticks = step === undefined ? 1 : range / step;
  const limit = Math.round(ticks);
  if (!Number.isFinite(ticks) || limit < 1 || limit > 2 ** 24 || Math.abs(ticks - limit) > 1e-7)
    throw new RangeError("Slider step must divide the range into 1–16777216 ticks");
  function clamp(position: number) {
    return Math.max(0, Math.min(limit, step === undefined ? position : Math.round(position)));
  }
  function fromPosition(position: number) {
    if (position === 0) return min;
    if (position === limit) return max;
    if (step === undefined) return min + position * range;
    const raw = min + position * step;
    const rounded = Number(raw.toPrecision(14));
    return Math.abs(raw - rounded) < step / 4 ? rounded : raw;
  }
  const position = clamp(((value - min) / range) * limit);
  const current = fromPosition(position);
  return (
    <Stack>
      <Label>{label + " · " + current}</Label>
      <NativeSlider
        layout={{ minHeight: 44 }}
        value={position}
        min={0}
        max={limit}
        step={step === undefined ? undefined : 1}
        disabled={disabled}
        onChange={(next) => {
          if (disabled || !Number.isFinite(next)) return;
          const result = fromPosition(clamp(next));
          if (result !== current) onValueChange(result);
        }}
      />
    </Stack>
  );
}
