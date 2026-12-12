import { processColor, View, type SharedViewProps, type ViewProps } from "nitro-ui-renderer";
import { useMemo, useState, type ReactNode } from "react";
import { useControlTint } from "../base/controls";
import {
  NativeColorPicker,
  NativeDisclosure,
  NativeGauge,
  NativePopover,
} from "./native";

/** Props for a {@link ColorPicker}. */
export interface ColorPickerProps extends Omit<SharedViewProps, "children"> {
  /** The picked colour, as a colour string or a 0xRRGGBBAA number. */
  value?: string | number;
  /** Called with the picked colour as `#RRGGBBAA`. */
  onChange?: (color: string) => void;
  /** The title of the system colour picker. */
  title?: string;
  /** Defaults to true. */
  supportsAlpha?: boolean;
}

/** A UIColorWell: tapping it opens the system colour picker. */
export function ColorPicker(props: ColorPickerProps): ReactNode {
  const { value, onChange, title, supportsAlpha, ...view } = props;
  return (
    <NativeColorPicker
      {...view}
      color={value === undefined ? -1 : typeof value === "number" ? value : processColor(value)}
      title={title ?? ""}
      supportsAlpha={supportsAlpha !== false}
      onChange={(color) =>
        onChange?.(`#${(color >>> 0).toString(16).padStart(8, "0").toUpperCase()}`)
      }
    />
  );
}

/** Props for a {@link Gauge}. */
export interface GaugeProps extends Omit<SharedViewProps, "children"> {
  value: number;
  /** Defaults to 0. */
  min?: number;
  /** Defaults to 1. */
  max?: number;
  label?: string;
  /** Defaults to `linear`. */
  gaugeStyle?: "linear" | "circular";
}

/** A value within a range, as a SwiftUI Gauge tinted with the theme. */
export function Gauge(props: GaugeProps): ReactNode {
  const { value, min, max, label, gaugeStyle, ...view } = props;
  const tintColor = useControlTint();
  return (
    <NativeGauge
      tintColor={tintColor}
      {...view}
      value={value}
      minimum={min ?? 0}
      maximum={max ?? 1}
      label={label ?? ""}
      gaugeStyle={gaugeStyle ?? "linear"}
    />
  );
}

/** Props for a {@link ControlGroup}. */
export interface ControlGroupProps extends ViewProps {
  children?: ReactNode;
}

/** Related controls, usually buttons, side by side on one rounded platter. */
export function ControlGroup(props: ControlGroupProps): ReactNode {
  const { layout, style, children, ...view } = props;
  return (
    <View
      {...view}
      layout={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-evenly",
        padding: 4,
        ...layout,
      }}
      style={{ background: "#7676801F", cornerRadius: 12, ...style }}
    >
      {children}
    </View>
  );
}

/** Props for a {@link DisclosureGroup}. */
export interface DisclosureGroupProps extends ViewProps {
  title: string;
  /** Whether the content shows; without it the group keeps its own state. */
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  children?: ReactNode;
}

/** A title row with a chevron that shows or hides its children. */
export function DisclosureGroup(props: DisclosureGroupProps): ReactNode {
  const { title, expanded, onExpandedChange, children, ...view } = props;
  const [own, setOwn] = useState(false);
  const shown = expanded ?? own;
  const tintColor = useControlTint();
  return (
    <View {...view}>
      <NativeDisclosure
        title={title}
        expanded={shown}
        tintColor={tintColor}
        onToggle={(next) => {
          setOwn(next);
          onExpandedChange?.(next);
        }}
      />
      {shown ? <View layout={{ paddingLeft: 16 }}>{children}</View> : null}
    </View>
  );
}

/** Props for a {@link Popover}. */
export interface PopoverProps extends ViewProps {
  /** Whether the popover shows; it shows what this says. */
  open: boolean;
  /** Called when the user dismisses the popover by tapping outside it. */
  onDismiss?: () => void;
  /** What the popover shows. */
  content: ReactNode;
  /** The view the popover points at. */
  children?: ReactNode;
}

/** Shows `content` in a popover pointing at its children. Set `open` to false in `onDismiss`. */
export function Popover(props: PopoverProps): ReactNode {
  const { open, onDismiss, content, children, ...view } = props;
  return (
    <View {...view}>
      {children}
      <NativePopover
        layout={POPOVER_LAYOUT}
        open={open}
        onDismiss={() => onDismiss?.()}
      >
        <View layout={{ padding: 16, flexShrink: 0 }}>{content}</View>
      </NativePopover>
    </View>
  );
}

// Overlay is a layout primitive that works the same on both platforms; it lives in the shared layer.
export { Overlay, type OverlayAlignment, type OverlayProps } from "../Overlay";

// Laid out hidden at a fixed width from the top-left, wherever the popover is declared. Its
// parent clamps the height of an absolute child, so it is tall and the popover fits itself to
// the unshrinking content inside it.
const POPOVER_LAYOUT = { position: "absolute", top: 0, left: 0, width: 260, height: 2000 } as const;
