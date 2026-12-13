import { Platform } from "nitro-ui-core";
import { View, type ViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";

/** Props for a {@link ButtonGroup}. */
export interface ButtonGroupProps extends ViewProps {
  /** Usually `Button`s, `IconButton`s or `ToggleButton`s. */
  children?: ReactNode;
}

/**
 * Related buttons side by side: SwiftUI's ControlGroup on iOS (one rounded platter behind them)
 * and Material 3's standard button group on Android (a row with 8dp between the buttons).
 */
export function ButtonGroup(props: ButtonGroupProps): ReactNode {
  const { layout, style, children, ...view } = props;
  if (Platform.OS === "android")
    return (
      <View
        {...view}
        {...(style === undefined ? {} : { style })}
        layout={{ flexDirection: "row", alignItems: "center", gap: 8, ...layout }}
      >
        {children}
      </View>
    );
  return (
    <View
      {...view}
      layout={{ flexDirection: "row", alignItems: "center", justifyContent: "space-evenly", padding: 4, ...layout }}
      style={{ background: "#7676801F", cornerRadius: 12, ...style }}
    >
      {children}
    </View>
  );
}

/** {@link ButtonGroup} under SwiftUI's name. */
export const ControlGroup = ButtonGroup;

/** Props for a {@link ControlGroup}. */
export type ControlGroupProps = ButtonGroupProps;
