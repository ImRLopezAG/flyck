import { Motion } from "flyck/motion";
import { Icon } from "@flyck/ui";
import { useScaledFontSize } from "flyck/kit";
import { Text, View } from "nitro-ui-renderer";
import {
  Children,
  Fragment,
  createContext,
  isValidElement,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Button } from "./button";
import { Stack } from "./layout";
import { BottomPanel, useDisclosure, type OverlayProps } from "./overlay";
import { useColors } from "./theme";

export type SelectProps = OverlayProps & {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
};

type ItemProps = { value: string; children: string; disabled?: boolean };
type Slot = { children: ReactNode };

const Selection = createContext<
  | (ReturnType<typeof useDisclosure> & {
      value?: string;
      label?: string;
      disabled?: boolean;
      choose: (value: string) => void;
    })
  | null
>(null);

function useSelection() {
  const state = useContext(Selection);
  if (!state) throw new Error("Place Select slots inside Select");
  return state;
}

// Read the label even while native sheet content is unmounted.
function labelFor(children: ReactNode, value: string): string | undefined {
  let label: string | undefined;
  Children.forEach(children, (child) => {
    if (label !== undefined || !isValidElement<Slot>(child)) return;
    if (child.type === SelectItem && isValidElement<ItemProps>(child) && child.props.value === value) {
      label = child.props.children;
    } else if (child.type === SelectGroup || child.type === SelectContent || child.type === Fragment) {
      label = labelFor(child.props.children, value);
    }
  });
  return label;
}

export function Select(props: SelectProps) {
  const disclosure = useDisclosure(props);
  const [internal, setInternal] = useState(props.defaultValue);
  const controlled = "value" in props;
  const value = controlled ? props.value : internal;
  const label = useMemo(
    () => (value === undefined ? undefined : (labelFor(props.children, value) ?? value)),
    [props.children, value],
  );
  function choose(next: string) {
    if (props.disabled) return;
    if (!controlled) setInternal(next);
    disclosure.setOpen(false);
    if (value !== next) props.onValueChange?.(next);
  }
  return (
    <Selection.Provider value={{ ...disclosure, value, label, disabled: props.disabled, choose }}>
      {props.children}
    </Selection.Provider>
  );
}

export function SelectTrigger({
  children,
  accessibilityLabel,
  size = "default",
  invalid,
}: Slot & {
  accessibilityLabel: string;
  size?: "default" | "sm";
  invalid?: boolean;
}) {
  const { label, disabled, open, setOpen } = useSelection();
  const colors = useColors();
  const borderColor = invalid ? colors.destructive : open ? colors.ring : colors.input;
  return (
    <Button
      variant="outline"
      size={size}
      disabled={disabled}
      accessibilityLabel={[accessibilityLabel, label, invalid ? "Invalid" : undefined].filter(Boolean).join(", ")}
      layout={{ justifyContent: "space-between", paddingHorizontal: 12, width: "100%" }}
      style={{
        borderColor,
        background: colors.dark ? "#ffffff0b" : "#00000000",
        boxShadow: [
          { offsetX: 0, offsetY: 1, blurRadius: 2, color: "#0000000d" },
          ...(invalid || open
            ? [{ offsetX: 0, offsetY: 0, spreadDistance: 3, color: borderColor + (invalid ? "33" : "80") }]
            : []),
        ],
      }}
      onPress={() => setOpen(true)}
    >
      {children}
      <Motion.View animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.16 }}>
        <Icon
          icon={{ ios: "chevron.down", android: "expand_more" }}
          size={16}
          color={colors.mutedForeground}
          style={{ opacity: 0.5 }}
        />
      </Motion.View>
    </Button>
  );
}

export function SelectValue({ placeholder = "Select…" }: { placeholder?: string }) {
  const { label } = useSelection();
  const colors = useColors();
  const scale = useScaledFontSize();
  return (
    <Text
      iosRenderer="core-text"
      layout={{ flexShrink: 1 }}
      numberOfLines={1}
      fontSize={scale(14)}
      color={label === undefined ? colors.mutedForeground : colors.foreground}
    >
      {label ?? placeholder}
    </Text>
  );
}

export function SelectContent({ children }: Slot) {
  const { open, setOpen, disabled } = useSelection();
  const colors = useColors();
  if (!open || disabled) return null;
  return (
    <BottomPanel onDismiss={() => setOpen(false)}>
      <Stack
        layout={{ gap: 0, padding: 4, borderWidth: 1 }}
        style={{
          cornerRadius: 8,
          background: colors.popover,
          borderColor: colors.border,
          boxShadow: [{ offsetX: 0, offsetY: 4, blurRadius: 6, spreadDistance: -1, color: "#0000001a" }],
        }}
      >
        {children}
      </Stack>
    </BottomPanel>
  );
}

export function SelectGroup({ children }: Slot) {
  return <Stack layout={{ gap: 0 }}>{children}</Stack>;
}

export function SelectLabel({ children }: { children: string }) {
  const colors = useColors();
  const scale = useScaledFontSize();
  return (
    <Text
      iosRenderer="label"
      layout={{ paddingHorizontal: 8, paddingVertical: 6 }}
      fontSize={scale(12)}
      color={colors.mutedForeground}
    >
      {children}
    </Text>
  );
}

export function SelectItem({ value, children, disabled }: ItemProps) {
  const state = useSelection();
  const colors = useColors();
  const scale = useScaledFontSize();
  const selected = state.value === value;
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={disabled || state.disabled}
      selected={selected}
      onPress={() => {
        if (!disabled) state.choose(value);
      }}
      accessibilityLabel={children}
      layout={{ width: "100%", justifyContent: "space-between", paddingHorizontal: 8 }}
      style={{ cornerRadius: 6, background: selected ? colors.accent : "#00000000" }}
    >
      <Text
        iosRenderer="label"
        layout={{ flexShrink: 1 }}
        fontSize={scale(14)}
        color={selected ? colors.accentForeground : colors.popoverForeground}
      >
        {children}
      </Text>
      {selected && <Icon icon="checkmark" size={16} color={colors.accentForeground} />}
    </Button>
  );
}

export function SelectSeparator() {
  return (
    <View layout={{ height: 1, marginHorizontal: -4, marginVertical: 4 }} style={{ background: useColors().border }} />
  );
}
