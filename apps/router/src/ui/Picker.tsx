import type { SharedViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";
// accessibility — begin
import { useAuditedControl } from "../a11y/audit";
// accessibility — end
import { NativePicker, useControlTint } from "./base/controls";
import { platformProps } from "./Button";
import { SegmentedControl } from "./SegmentedControl";

/** Props a picker has on both platforms. */
export interface PickerOptions {
  options: readonly string[];
  /** The selected option; the picker shows what this says. */
  selectedIndex: number;
  onChange?: (index: number) => void;
  /** The field's label on Android; read to accessibility on iOS. */
  title?: string;
  disabled?: boolean;
  /** `menu` (the default) opens the options in a menu; `segmented` shows them as a {@link SegmentedControl}. */
  variant?: "menu" | "segmented";
}

/** Props for a {@link Picker}; `ios` and `android` win over the shared props. */
export type PickerProps = Omit<SharedViewProps, "children"> &
  PickerOptions & { ios?: Partial<PickerOptions>; android?: Partial<PickerOptions> };

/**
 * One option out of a list: a pop-up UIButton menu on iOS and an exposed dropdown menu on
 * Android, or with `variant="segmented"` SwiftUI's segmented picker as a {@link SegmentedControl}.
 */
export function Picker(props: PickerProps): ReactNode {
  const { options, selectedIndex, onChange, title, disabled, variant, ...view } = platformProps(props);
  const tintColor = useControlTint();
  // accessibility — begin
  // A segmented picker reads its segments' own titles.
  useAuditedControl("Picker", variant === "segmented" ? "segments" : title, (view as { layout?: object }).layout);
  // accessibility — end
  if (variant === "segmented") {
    return (
      <SegmentedControl
        {...view}
        segments={options}
        selectedIndex={selectedIndex}
        onChange={onChange}
        disabled={disabled}
      />
    );
  }
  return (
    <NativePicker
      tintColor={tintColor}
      {...view}
      title={title ?? ""}
      options={options as string[]}
      selectedIndex={selectedIndex}
      disabled={disabled === true}
      onChange={(index) => onChange?.(index)}
    />
  );
}

/** {@link Picker} under its Compose name. */
export const ExposedDropdownMenuBox = Picker;
