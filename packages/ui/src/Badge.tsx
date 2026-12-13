import { Platform } from "nitro-ui-core";
import { Text, View, useColorScheme, type SharedViewProps, type ViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";
import { nativeSystemColors, useOptionalTheme } from "flyck/kit";
import { rgba, useMaterialTheme } from "./base/materialTheme";
import { NativeBadge } from "./android/native";

/** Props for a {@link Badge}. */
export interface BadgeProps extends Omit<SharedViewProps, "children"> {
  /** Short text, such as a count; without it the badge is a small dot. */
  text?: string | number;
  /** The fill; the theme's notification colour, else the platform's red (Material's error role). */
  containerColor?: string;
  /** The text colour; white on iOS, Material's on-error role on Android. */
  contentColor?: string;
}

/** iOS's badge red, used only without the native module, as in Node tests. */
const IOS_RED = { light: "#FF3B30", dark: "#FF453A" } as const;

/**
 * A count or a dot that marks something new: a red capsule on iOS, as on tab bar items and app
 * icons, and a Material 3 badge on Android. Put it in a {@link Badged} to pin it to an icon.
 */
export function Badge(props: BadgeProps): ReactNode {
  return Platform.OS === "android" ? <MaterialBadge {...props} /> : <CapsuleBadge {...props} />;
}

function MaterialBadge(props: BadgeProps): ReactNode {
  const { text, containerColor, contentColor, layout, ...view } = props;
  const theme = useMaterialTheme();
  const label = text === undefined ? "" : String(text);
  return (
    <NativeBadge
      {...view}
      layout={label === "" ? { width: 6, height: 6, ...layout } : { height: 16, ...layout }}
      text={label}
      containerColor={rgba(containerColor ?? theme.colors.error)}
      contentColor={rgba(contentColor)}
    />
  );
}

function CapsuleBadge(props: BadgeProps): ReactNode {
  const { text, containerColor, contentColor, layout, style, ...view } = props;
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const notification = useOptionalTheme()?.colors.notification;
  const fill =
    containerColor ?? notification ?? nativeSystemColors(["systemRed"], scheme === "dark")?.[0] ?? IOS_RED[scheme];
  const label = text === undefined ? "" : String(text);
  if (label === "")
    return (
      <View
        {...view}
        layout={{ width: 10, height: 10, ...layout }}
        style={{ background: fill, cornerRadius: 5, ...style }}
      />
    );
  return (
    <View
      {...view}
      layout={{
        height: 18,
        minWidth: 18,
        paddingHorizontal: 5,
        alignItems: "center",
        justifyContent: "center",
        ...layout,
      }}
      style={{ background: fill, cornerRadius: 9, ...style }}
    >
      <Text fontSize={13} fontWeight="medium" color={contentColor ?? "#FFFFFF"} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** Props for a {@link Badged}. */
export interface BadgedProps extends ViewProps {
  /** Usually a {@link Badge}. */
  badge: ReactNode;
  children?: ReactNode;
}

/** Its children, usually an icon, with `badge` over their top-trailing corner. */
export function Badged(props: BadgedProps): ReactNode {
  const { badge, layout, children, ...view } = props;
  // iOS centres the larger capsule nearer the corner; Material insets its badge by 4dp and 6dp.
  const corner = Platform.OS === "android" ? { top: -4, right: -6 } : { top: -7, right: -9 };
  return (
    <View {...view} layout={{ alignSelf: "flex-start", ...layout }}>
      {children}
      <View layout={{ position: "absolute", ...corner, alignItems: "flex-end" }}>{badge}</View>
    </View>
  );
}

/** {@link Badged} under Material's name. */
export const BadgedBox = Badged;

/** Props for a {@link BadgedBox}. */
export type BadgedBoxProps = BadgedProps;
