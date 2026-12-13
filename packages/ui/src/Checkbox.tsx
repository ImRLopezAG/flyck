import { Platform } from "nitro-ui-core";
import { useColorScheme, type SharedViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";
import { nativeSystemColors } from "flyck/kit";
import { rgba, useMaterialTheme } from "./base/materialTheme";
import { useControlTint } from "./base/controls";
import { useStableCallback } from "./base/controlled";
import { NativeCheckbox } from "./android/native";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { ListItem } from "./Form";

/** Props for a {@link Checkbox}. */
export interface CheckboxProps extends Omit<SharedViewProps, "children"> {
  /** Whether it is checked; the checkbox shows what this says. */
  checked: boolean;
  onChange?: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
}

/**
 * One of several choices that can each be on. iOS has no checkbox: with a `label` it is a row with
 * a checkmark while checked, as multiple-choice lists in Settings are (put it in a `Section`), and
 * without one it is a completion circle, as in Reminders. Android draws a MaterialCheckBox.
 */
export function Checkbox(props: CheckboxProps): ReactNode {
  if (Platform.OS === "android") return <MaterialCheckbox {...props} />;
  const { checked, onChange, label, disabled, ...view } = props;
  return label === undefined ? (
    <Button
      {...view}
      title={checked ? "Checked" : "Unchecked"}
      icon={checked ? "checkmark.circle.fill" : "circle"}
      iconOnly
      ios={{ variant: "plain" }}
      disabled={disabled === true}
      onPress={() => onChange?.(!checked)}
    />
  ) : (
    <CheckmarkRow
      {...view}
      title={label}
      checked={checked}
      disabled={disabled === true}
      onPress={() => onChange?.(!checked)}
    />
  );
}

/**
 * A grouped-list row with a checkmark at its end while `checked`; it can't be pressed while disabled.
 * VoiceOver reads it as one element: the title, then checked or not, or selected in a single-choice list.
 */
export function CheckmarkRow(
  props: Omit<SharedViewProps, "children"> & {
    title: string;
    checked: boolean;
    disabled: boolean;
    onPress: () => void;
    /** `single` for one choice of several, read as an inline picker's rows are. */
    choice?: "multiple" | "single";
  },
): ReactNode {
  const { title, checked, disabled, onPress, choice, ...view } = props;
  const tint = useControlTint();
  const dark = useColorScheme() === "dark";
  // The checkmark takes the accent colour, as in Settings: the theme's primary, else system blue.
  const accent = tint !== -1 ? tint : (nativeSystemColors(["systemBlue"], dark)?.[0] ?? (dark ? "#0A84FF" : "#007AFF"));
  return (
    <ListItem
      {...view}
      title={title}
      dimmed={disabled}
      accessibilityLabel={title}
      {...(choice === "single"
        ? checked
          ? { accessibilityState: "selected" as const }
          : {}
        : { accessibilityState: checked ? ("checked" as const) : ("unchecked" as const) })}
      trailing={checked ? <Icon icon="checkmark" size={17} color={accent} /> : undefined}
      {...(disabled ? {} : { onPress })}
    />
  );
}

function MaterialCheckbox(props: CheckboxProps): ReactNode {
  const { checked, onChange, label, disabled, ...view } = props;
  const theme = useMaterialTheme();
  return (
    <NativeCheckbox
      tintColor={rgba(theme.colors.primary)}
      {...view}
      checked={checked}
      label={label ?? ""}
      disabled={disabled === true}
      onChange={useStableCallback(onChange)}
    />
  );
}
