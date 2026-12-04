import type { SharedViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";
import { viewPropsOf } from "./action";
import { NativeSegmented, useControlTint } from "./base/controls";

/** Props for a {@link SegmentedControl}. */
export interface SegmentedControlProps extends Omit<SharedViewProps, "children"> {
  segments: readonly string[];
  /** The selected segment; the control shows what this says. */
  selectedIndex: number;
  onChange?: (index: number) => void;
  disabled?: boolean;
}

/**
 * Mutually exclusive segments: a UISegmentedControl on iOS (SwiftUI's segmented Picker) and a
 * Material segmented button row on Android.
 */
export function SegmentedControl(props: SegmentedControlProps): ReactNode {
  const { segments, selectedIndex, onChange, disabled } = props;
  const tintColor = useControlTint();
  return (
    <NativeSegmented
      tintColor={tintColor}
      {...viewPropsOf(props as unknown as Record<string, unknown>)}
      segments={segments as string[]}
      selectedIndex={selectedIndex}
      disabled={disabled === true}
      onChange={(index) => onChange?.(index)}
    />
  );
}

/** {@link SegmentedControl} under its Compose name. */
export const SegmentedButton = SegmentedControl;
/** {@link SegmentedControl} under SwiftUI's name for a segmented picker. */
export const Picker = SegmentedControl;
