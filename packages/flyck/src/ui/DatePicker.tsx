import type { SharedViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";
import { NativeDatePicker, useControlTint } from "./base/controls";
import { platformProps } from "./Button";

/** Props a date picker has on both platforms. */
export interface DatePickerOptions {
  /** The picked moment; the picker shows what this says. */
  value: Date;
  onChange?: (value: Date) => void;
  /** Defaults to `date`. */
  mode?: "date" | "time" | "datetime";
  min?: Date;
  max?: Date;
  disabled?: boolean;
}

/** iOS options; they win over the shared props. */
export interface IosDatePickerOptions extends Partial<DatePickerOptions> {
  /** The UIDatePicker style; defaults to `compact`. */
  pickerStyle?: "compact" | "inline" | "wheels";
}

/** Props for a {@link DatePicker}. */
export type DatePickerProps = Omit<SharedViewProps, "children"> &
  DatePickerOptions & { ios?: IosDatePickerOptions; android?: Partial<DatePickerOptions> };

/**
 * A date or time: a UIDatePicker on iOS, and on Android a field that opens the platform's date
 * and time dialogs.
 */
export function DatePicker(props: DatePickerProps): ReactNode {
  const merged = platformProps(props) as DatePickerOptions & IosDatePickerOptions & Record<string, unknown>;
  const { value, onChange, mode, min, max, disabled, pickerStyle, ...view } = merged;
  const tintColor = useControlTint();
  return (
    <NativeDatePicker
      tintColor={tintColor}
      {...view}
      value={value.getTime()}
      mode={mode ?? "date"}
      minimum={min?.getTime() ?? Number.NaN}
      maximum={max?.getTime() ?? Number.NaN}
      pickerStyle={pickerStyle ?? "compact"}
      disabled={disabled === true}
      onChange={(next) => onChange?.(new Date(next))}
    />
  );
}

/** {@link DatePicker} under its Compose name. */
export const DateTimePicker = DatePicker;
