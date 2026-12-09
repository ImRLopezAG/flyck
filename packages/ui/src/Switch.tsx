import { Platform } from "nitro-ui-core";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import { useContext, type ReactNode } from "react";
import { useScaledFontSize } from "flyck/kit";
import { useOptionalTheme } from "flyck/kit";
import { InRowContext } from "./rowContext";
// accessibility — begin
import { useAuditedControl } from "flyck/kit";
// accessibility — end
import { NativeSwitch, useControlTint } from "./base/controls";
import { useStableCallback } from "./base/controlled";
import { platformProps } from "./Button";

/** Props a switch has on both platforms. */
export interface SwitchOptions {
  /** Whether it is on; the switch shows what this says. */
  value: boolean;
  onChange?: (value: boolean) => void;
  /**
   * Shown at the start of the switch's row, as in Settings: the switch sits at the row's end and
   * the whole row toggles it on Android. Directly in a `Section` the row takes the card's inset.
   */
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
  const inRow = useContext(InRowContext);
  const control = (
    <NativeSwitch
      tintColor={tintColor}
      {...(Platform.OS === "ios" && title !== undefined && inRow !== "row" ? {} : view)}
      value={value}
      title={title ?? ""}
      disabled={disabled === true}
      onChange={useStableCallback(onChange)}
    />
  );
  // iOS draws a UISwitch alone, so a titled one gets its label here, laid out as a Settings row.
  if (Platform.OS !== "ios" || title === undefined || inRow === "row") return control;
  return (
    <TitledRow title={title} inSection={inRow === "section"} view={view}>
      {control}
    </TitledRow>
  );
}

function TitledRow(props: { title: string; inSection: boolean; view: object; children: ReactNode }): ReactNode {
  const { title, view, children } = props;
  const inRow = props.inSection ? "section" : false;
  const scaled = useScaledFontSize();
  const text = useOptionalTheme()?.colors.text;
  return (
    <View
      {...view}
      layout={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 44,
        ...(inRow === "section" ? { paddingHorizontal: 16, paddingVertical: 6 } : {}),
        ...(view as { layout?: object }).layout,
      }}
    >
      <Text
        layout={{ flexGrow: 1, flexShrink: 1 }}
        fontSize={scaled(17)}
        // A switch's title wraps when it is long or the text is large.
        iosRenderer="label"
        {...(text === undefined ? {} : { color: text })}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

/** {@link Switch} under SwiftUI's name. */
export const Toggle = Switch;
