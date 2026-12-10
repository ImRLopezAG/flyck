import type { SharedViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";
import { NativeSlider, useControlTint } from "./base/controls";
import { useStableCallback } from "./base/controlled";
import { platformProps } from "./Button";

/** Props a slider has on both platforms. */
export interface SliderOptions {
  /** The current value; the slider shows what this says. */
  value: number;
  onChange?: (value: number) => void;
  /** Defaults to 0. */
  min?: number;
  /** Defaults to 1. */
  max?: number;
  /** The distance between allowed values; a continuous track without it. */
  step?: number;
  disabled?: boolean;
}

/** Props for a {@link Slider}; `ios` and `android` win over the shared props. */
export type SliderProps = Omit<SharedViewProps, "children"> &
  SliderOptions & { ios?: Partial<SliderOptions>; android?: Partial<SliderOptions> };

/** A value picked along a track: a UISlider on iOS and a Material Slider on Android. */
export function Slider(props: SliderProps): ReactNode {
  const { value, onChange, min, max, step, disabled, ...view } = platformProps(props);
  const tintColor = useControlTint();
  return (
    <NativeSlider
      tintColor={tintColor}
      {...view}
      value={value}
      minimum={min ?? 0}
      maximum={max ?? 1}
      step={step ?? 0}
      disabled={disabled === true}
      onChange={useStableCallback(onChange)}
    />
  );
}
