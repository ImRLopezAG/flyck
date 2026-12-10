import { Text, type ColorValue, type ViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";
import { useOptionalTheme } from "flyck/kit";
import { Icon, type PlatformIcon } from "./Icon";
import { HStack } from "./layout";

/** Props for a {@link Label}. */
export type LabelProps = Omit<ViewProps, "children"> & {
  title: string;
  icon?: string | PlatformIcon;
  /** The title's colour; defaults to the theme's text colour. */
  color?: ColorValue;
};

/** A title with an icon before it, like SwiftUI's Label. */
export function Label({ title, icon, color, layout, ...view }: LabelProps): ReactNode {
  const theme = useOptionalTheme();
  const text = color ?? theme?.colors.text;
  return (
    <HStack {...view} spacing={8} layout={{ alignItems: "center", ...layout }}>
      {icon === undefined ? null : <Icon icon={icon} size={20} />}
      <Text color={text} iosRenderer="label">
        {title}
      </Text>
    </HStack>
  );
}
