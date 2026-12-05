import { Platform } from "nitro-ui-core";
import { TapGestureRecognizer, Text, View, useColorScheme, useSafeAreaInsets, type ViewProps } from "nitro-ui-renderer";
import { Children, Fragment, isValidElement, useMemo, useRef, type ReactNode } from "react";
import { useOptionalTheme } from "../theme/useTheme";
import { Divider } from "./Divider";
import { Icon, type PlatformIcon } from "./Icon";

/** The grouped-list colours of each platform, for an app without a theme. */
const PALETTE = {
  ios: {
    light: { background: "#F2F2F7", card: "#FFFFFF", text: "#000000", secondary: "#3C3C4399" },
    dark: { background: "#000000", card: "#1C1C1E", text: "#FFFFFF", secondary: "#EBEBF599" },
  },
  android: {
    light: { background: "#FEF7FF", card: "#F3EDF7", text: "#1D1B20", secondary: "#49454F" },
    dark: { background: "#141218", card: "#211F26", text: "#E6E0E9", secondary: "#CAC4D0" },
  },
} as const;

function useFormColors() {
  const theme = useOptionalTheme();
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const own = PALETTE[Platform.OS === "android" ? "android" : "ios"][scheme];
  if (theme === undefined) return own;
  const { background, card, text } = theme.colors;
  return { background, card, text, secondary: own.secondary };
}

/** Props for a {@link Form}. */
export type FormProps = ViewProps;

/** Grouped settings rows on the platform's grouped background; put {@link Section}s in it. */
export function Form({ layout, style, ...view }: FormProps): ReactNode {
  const colors = useFormColors();
  // The side insets keep rows clear of a landscape notch or Dynamic Island, as system lists do.
  const insets = useSafeAreaInsets();
  return (
    <View
      {...view}
      layout={{
        flexDirection: "column",
        gap: 24,
        paddingVertical: 16,
        paddingLeft: 16 + insets.left,
        paddingRight: 16 + insets.right,
        ...layout,
      }}
      style={{ background: colors.background, ...style }}
    />
  );
}

/** Props for a {@link Section}. */
export type SectionProps = ViewProps & {
  /** Shown above the rows. */
  header?: string;
  /** Shown below the rows. */
  footer?: string;
};

/**
 * Rows grouped in a rounded card with a line between them, like an inset-grouped section on iOS
 * and a list in a Material card on Android.
 */
export function Section({ header, footer, children, layout, style, ...view }: SectionProps): ReactNode {
  const colors = useFormColors();
  const rows = Children.toArray(children);
  const caption = { paddingHorizontal: 16 } as const;
  return (
    <View {...view} layout={{ flexDirection: "column", gap: 6, ...layout }}>
      {header === undefined ? null : (
        <Text layout={caption} fontSize={13} color={colors.secondary}>
          {Platform.OS === "ios" ? header.toUpperCase() : header}
        </Text>
      )}
      <View
        layout={{ flexDirection: "column", overflow: "hidden" }}
        style={{ background: colors.card, cornerRadius: Platform.OS === "ios" ? 10 : 16, ...style }}
      >
        {rows.map((row, index) => (
          <Fragment key={isValidElement(row) ? row.key : index}>
            {index === 0 ? null : <Divider layout={{ marginLeft: 16 }} />}
            {row}
          </Fragment>
        ))}
      </View>
      {footer === undefined ? null : (
        <Text layout={caption} fontSize={13} color={colors.secondary}>
          {footer}
        </Text>
      )}
    </View>
  );
}

/** Props for a {@link ListItem}. */
export type ListItemProps = Omit<ViewProps, "children"> & {
  title: string;
  /** A second line under the title. */
  subtitle?: string;
  /** An icon before the title. */
  icon?: string | PlatformIcon;
  /** A view or value after the title, such as a Switch or a detail string. */
  trailing?: ReactNode;
  /** Makes the row pressable. */
  onPress?: () => void;
};

/** One row of a {@link Section}: an icon, a title and subtitle, and a trailing view. */
export function ListItem(props: ListItemProps): ReactNode {
  const { title, subtitle, icon, trailing, onPress, layout, ...view } = props;
  const colors = useFormColors();
  const latest = useRef(onPress);
  latest.current = onPress;
  const gestures = useMemo(() => {
    const tap = new TapGestureRecognizer();
    tap.onTap = () => latest.current?.();
    return [tap];
  }, []);
  return (
    <View
      {...view}
      gestureRecognizers={onPress === undefined ? undefined : gestures}
      layout={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: Platform.OS === "ios" ? 44 : 56,
        paddingHorizontal: 16,
        paddingVertical: 8,
        ...layout,
      }}
    >
      {icon === undefined ? null : <Icon icon={icon} size={22} />}
      <View layout={{ flexDirection: "column", flexGrow: 1, flexShrink: 1 }}>
        <Text fontSize={17} color={colors.text}>
          {title}
        </Text>
        {subtitle === undefined ? null : (
          <Text fontSize={14} color={colors.secondary}>
            {subtitle}
          </Text>
        )}
      </View>
      {typeof trailing === "string" ? (
        <Text fontSize={17} color={colors.secondary}>
          {trailing}
        </Text>
      ) : (
        trailing
      )}
    </View>
  );
}
