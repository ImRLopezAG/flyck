import { DatePicker as NativeDatePicker } from "@flyck/ui";
import { Label } from "./label";
import { Stack } from "./layout";

/** Local calendar dates (YYYY-MM-DD), independent of UTC offsets. */
export interface DatePickerProps {
  label: string;
  value: string;
  min?: string;
  max?: string;
  disabled?: boolean;
  onValueChange: (date: string) => void;
}
function civilDate(date: Date) {
  return [
    String(date.getFullYear()).padStart(4, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
function localNoon(day: string) {
  const date = new Date(day + "T12:00:00");
  if (!Number.isFinite(date.getTime()) || civilDate(date) !== day)
    throw new RangeError("Expected a valid local date in YYYY-MM-DD format");
  return date;
}
export function DatePicker({ label, value, min, max, onValueChange, disabled }: DatePickerProps) {
  const start = min === undefined ? undefined : localNoon(min);
  const end = max === undefined ? undefined : localNoon(max);
  const current = localNoon(value);
  if ((start && current < start) || (end && current > end)) throw new RangeError("DatePicker value outside range");
  return (
    <Stack>
      <Label>{label}</Label>
      <NativeDatePicker
        value={current}
        min={start}
        max={end}
        mode="date"
        disabled={disabled}
        layout={{ minHeight: 44 }}
        onChange={(next) => {
          const day = civilDate(next);
          if (!disabled && day !== value && (!min || day >= min) && (!max || day <= max)) onValueChange(day);
        }}
      />
    </Stack>
  );
}
