import { Platform } from "nitro-ui-core";
import type { SharedViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";
import { rgba, useMaterialTheme } from "./base/materialTheme";
import { useStableCallback } from "./base/controlled";
import { NativeToggleButton } from "./android/native";
import { Button } from "./Button";

/** Props a toggle button has on both platforms. */
export interface ToggleButtonOptions {
  title: string;
  /** Whether it is on; the button shows what this says. */
  checked: boolean;
  onChange?: (checked: boolean) => void;
  /** An SF Symbol name on iOS, a drawable resource name on Android. */
  icon?: string;
  disabled?: boolean;
}

/** Props for a {@link ToggleButton}; `ios` and `android` win over the shared props. */
export type ToggleButtonProps = Omit<SharedViewProps, "children"> &
  ToggleButtonOptions & { ios?: Partial<ToggleButtonOptions>; android?: Partial<ToggleButtonOptions> };

/**
 * A button that stays on or off: SwiftUI's `Toggle` in the `.button` style on iOS (a borderless
 * button, tinted while on) and a checkable MaterialButton on Android (tonal off, primary on).
 */
export function ToggleButton(props: ToggleButtonProps): ReactNode {
  const { ios, android, ...shared } = props;
  if (Platform.OS === "android") return <MaterialToggleButton {...shared} {...android} />;
  const { title, checked, onChange, icon, disabled, ...view } = { ...shared, ...ios };
  return (
    <Button
      {...view}
      title={title}
      {...(icon === undefined ? {} : { icon })}
      ios={{ variant: checked ? "tinted" : "plain" }}
      disabled={disabled === true}
      onPress={() => onChange?.(!checked)}
    />
  );
}

function MaterialToggleButton(props: Omit<SharedViewProps, "children"> & ToggleButtonOptions): ReactNode {
  const { title, checked, onChange, icon, disabled, ...view } = props;
  const theme = useMaterialTheme();
  return (
    <NativeToggleButton
      tintColor={rgba(theme.colors.primary)}
      {...view}
      title={title}
      icon={icon ?? ""}
      checked={checked}
      disabled={disabled === true}
      onChange={useStableCallback(onChange)}
    />
  );
}
