import type { SharedViewProps } from "nitro-ui-renderer";
import type { ReactNode, Ref } from "react";
import { viewPropsOf } from "flyck/kit";
import { useControlled, useMergedRef } from "./base/controlled";
import { NativeSegmented, useControlTint } from "./base/controls";
import type { ControlSegmented } from "./specs/Controls.nitro";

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
  const controlled = useControlled<ControlSegmented, number>(
    selectedIndex,
    (view, index) => (view.selectedIndex = index),
    onChange,
  );
  // The app's ref still gets the native view, beside the one that keeps it on a rejected value.
  const ref = useMergedRef((props as { ref?: Ref<unknown> }).ref, controlled.ref);
  return (
    <NativeSegmented
      tintColor={tintColor}
      {...viewPropsOf(props as unknown as Record<string, unknown>)}
      segments={segments as string[]}
      selectedIndex={selectedIndex}
      disabled={disabled === true}
      ref={ref as never}
      onChange={controlled.report}
    />
  );
}

/** {@link SegmentedControl} under its Compose name. */
export const SegmentedButton = SegmentedControl;
