import type { SharedViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";
// accessibility — begin
import { useAuditedControl } from "../a11y/audit";
// accessibility — end
import { NativeSwitch, useControlTint } from "./base/controls";
import { platformProps } from "./Button";

/** Props a switch has on both platforms. */
export interface SwitchOptions {
  /** Whether it is on; the switch shows what this says. */
  value: boolean;
  onChange?: (value: boolean) => void;
  /** Read to accessibility. */
  title?: string;
  disabled?: boolean;
}

/** Props for a {@link Switch}; `ios` and `android` win over the shared props. */
export type SwitchProps = Omit<SharedViewProps, "children"> &
  SwitchOptions & { ios?: Partial<SwitchOptions>; android?: Partial<SwitchOptions> };

/** An on/off switch: a UISwitch on iOS and a MaterialSwitch on Android. */
export function Switch(props: SwitchProps): ReactNode {
  const { value, onChange, title, disabled, ...view } = platformProps(props);
  const tintColor = useControlTint();
  // accessibility — begin
  useAuditedControl("Switch", title, (view as { layout?: object }).layout);
  // accessibility — end
  return (
    <NativeSwitch
      tintColor={tintColor}
      {...view}
      value={value}
      title={title ?? ""}
      disabled={disabled === true}
      onChange={(next) => onChange?.(next)}
    />
  );
}

/** {@link Switch} under SwiftUI's name. */
export const Toggle = Switch;
