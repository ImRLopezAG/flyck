import { Platform } from "nitro-ui-core";
import {
  Text,
  View,
  useColorScheme,
  useSafeAreaInsets,
  type ColorValue,
  type SharedViewProps,
  type ViewProps,
} from "nitro-ui-renderer";
import { Children, Fragment, isValidElement, type ReactNode } from "react";
import { useScaledFontSize } from "flyck/kit";
import { useAccessibility } from "flyck/kit";
import { nativeControlPalette, nativeSystemColors } from "flyck/kit";
import { controlPalette, paletteOf, useOptionalTheme } from "flyck/kit";
import { NativeRow } from "./base/controls";
import { useStableCallback } from "./base/controlled";
import { Divider } from "./Divider";
// capabilities — begin
import { gateCapability } from "flyck/kit";
import { provideNitroModule } from "flyck/kit";
import * as renderer from "nitro-ui-renderer";

provideNitroModule("nitro-ui-renderer", renderer);
// capabilities — end
import { Icon, type PlatformIcon } from "./Icon";
import { GroupedBackgroundContext, InRowContext } from "./rowContext";

/** The colours a grouped list draws with. */
interface FormColors {
  background: string | number;
  card: string | number;
  text: string | number;
  secondary: string | number;
  /** The disclosure chevron on iOS; the section header on Android. */
  accent: string | number;
}

/** iOS's grouped-list colours, read as dynamic system colours. */
const IOS_COLORS = [
  "systemGroupedBackground",
  "secondarySystemGroupedBackground",
  "label",
  "secondaryLabel",
  "tertiaryLabel",
] as const;

/** iOS's values for those colours, used only without the native module, as in Node tests. */
const IOS_FALLBACK = {
  light: ["#F2F2F7", "#FFFFFF", "#000000", "#3C3C4399", "#3C3C434D"],
  dark: ["#000000", "#1C1C1E", "#FFFFFF", "#EBEBF599", "#EBEBF54D"],
} as const;

/** Material 3's baseline roles, used only without the native module, as in Node tests. */
const ANDROID_FALLBACK = {
  light: {
    surface: "#FEF7FF",
    surfaceContainer: "#F3EDF7",
    onSurface: "#1D1B20",
    onSurfaceVariant: "#49454F",
    primary: "#6750A4",
  },
  dark: {
    surface: "#141218",
    surfaceContainer: "#211F26",
    onSurface: "#E6E0E9",
    onSurfaceVariant: "#CAC4D0",
    primary: "#D0BCFF",
  },
} as const;

/**
 * A grouped list's colours: iOS's system grouped background and cards, which follow the system
 * whatever the app's palette; on Android the surface roles of the Material scheme the app's
 * controls use, seeded from the theme or the wallpaper.
 */
function useFormColors(): FormColors {
  const theme = useOptionalTheme();
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  if (Platform.OS === "android") {
    const palette =
      (theme === undefined ? undefined : controlPalette()) ?? paletteOf(nativeControlPalette(scheme === "dark"));
    const roles = palette ?? ANDROID_FALLBACK[scheme];
    return {
      background: roles.surface,
      card: roles.surfaceContainer,
      text: roles.onSurface,
      secondary: roles.onSurfaceVariant,
      // Headers take the palette's primary for the scheme shown, as the controls do.
      accent: roles.primary,
    };
  }
  const [background, card, text, secondary, accent] =
    nativeSystemColors(IOS_COLORS, scheme === "dark") ?? IOS_FALLBACK[scheme];
  return { background, card, text, secondary, accent };
}

/** The text scale at which a row's trailing value moves under its title, as Settings does. */
const STACKED_SCALE = 1.35;

/** List metrics per platform: iOS 26's inset grouped list and Material 3's list. */
const metrics = () =>
  Platform.OS === "ios"
    ? {
        cardRadius: 26,
        rowHeight: 52,
        twoLineHeight: 60,
        title: 17,
        subtitle: 15,
        trailing: 17,
        caption: 13,
        icon: 22,
        sectionGap: 32,
      }
    : {
        cardRadius: 20,
        rowHeight: 56,
        twoLineHeight: 72,
        title: 16,
        subtitle: 14,
        trailing: 14,
        caption: 14,
        icon: 24,
        sectionGap: 32,
      };

/** Props for a {@link Form}. */
export type FormProps = ViewProps;

/** Grouped settings rows on the platform's grouped background; put {@link Section}s in it. */
export function Form({ layout, style, ...view }: FormProps): ReactNode {
  const colors = useFormColors();
  // The side insets keep rows clear of a landscape notch or Dynamic Island, as system lists do.
  const insets = useSafeAreaInsets();
  return (
    <GroupedBackgroundContext.Provider value={true}>
      <View
        {...view}
        layout={{
          flexDirection: "column",
          gap: metrics().sectionGap,
          paddingVertical: 16,
          paddingLeft: 16 + insets.left,
          paddingRight: 16 + insets.right,
          ...layout,
        }}
        style={{ background: colors.background, ...style }}
      />
    </GroupedBackgroundContext.Provider>
  );
}

/** Props for a {@link Section}. */
export type SectionProps = ViewProps & {
  /** Shown above the rows. */
  header?: string;
  /** Shown below the rows. */
  footer?: string;
  /**
   * Where the lines between rows start, from the card's leading edge; 16 by default. Rows with an
   * avatar set it to where their text starts, so the line runs under the text and not the avatar.
   */
  separatorInset?: number;
};

/**
 * Rows grouped in a rounded card, like an inset-grouped section on iOS, with a line between rows,
 * and a list in a Material card on Android, under a header in the primary colour.
 */
export function Section({
  header,
  footer,
  separatorInset = 16,
  children,
  layout,
  style,
  ...view
}: SectionProps): ReactNode {
  const colors = useFormColors();
  const scaled = useScaledFontSize();
  const rows = Children.toArray(children);
  const caption = { paddingHorizontal: 16 } as const;
  const ios = Platform.OS === "ios";
  return (
    <View {...view} layout={{ flexDirection: "column", gap: ios ? 6 : 8, ...layout }}>
      {header === undefined ? null : (
        <Text
          layout={caption}
          fontSize={scaled(ios ? metrics().caption : 14)}
          fontWeight={ios ? "regular" : "medium"}
          color={ios ? colors.secondary : colors.accent}
          // Headers and footers wrap when long or at large text sizes.
          iosRenderer="label"
        >
          {header}
        </Text>
      )}
      <View
        layout={{ flexDirection: "column", overflow: "hidden" }}
        style={{ background: colors.card, cornerRadius: metrics().cardRadius, ...style }}
      >
        {rows.map((row, index) => (
          <Fragment key={isValidElement(row) ? row.key : index}>
            {/* Material lists have no lines between rows. */}
            {index === 0 || !ios ? null : <Divider layout={{ marginLeft: separatorInset }} />}
            <InRowContext.Provider value="section">{row}</InRowContext.Provider>
          </Fragment>
        ))}
      </View>
      {footer === undefined ? null : (
        <Text layout={caption} fontSize={scaled(metrics().caption)} color={colors.secondary} iosRenderer="label">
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
  /** The most lines the title shows before it ends in an ellipsis; unlimited by default. */
  titleLines?: number;
  /** The most lines the subtitle shows before it ends in an ellipsis; unlimited by default. */
  subtitleLines?: number;
  /** The title's weight: `semibold` is the bold title of a Notes or Mail row. */
  titleWeight?: "regular" | "medium" | "semibold" | "bold";
  /** Dims the title, as a completed reminder's is; the icon and trailing view keep their colour. */
  dimmed?: boolean;
  /** Strikes the title through, as a completed task's is. */
  strikethrough?: boolean;
  /** An icon before the title. */
  icon?: string | PlatformIcon;
  /** The icon's colour; the theme's secondary text colour on Android and the platform's own on iOS by default. */
  iconColor?: ColorValue;
  /** A view before the title in place of `icon`, such as an avatar. */
  leading?: ReactNode;
  /**
   * A field in place of the title and subtitle, such as a TextField for a new item, so the row
   * keeps its insets and height while it is edited.
   */
  field?: ReactNode;
  /** What VoiceOver and TalkBack read for the row; the title and subtitle by default. */
  accessibilityLabel?: string;
  /** Announced with the label: a checked task is read as "Checked, Buy milk". */
  accessibilityState?: "checked" | "unchecked" | "mixed" | "selected";
  /** A view or value after the title, such as a Switch or a detail string. */
  trailing?: ReactNode;
  /** Makes the row pressable: it highlights while held on iOS and ripples on Android. */
  onPress?: () => void;
  /**
   * Shows iOS's disclosure chevron, for a row that opens another screen. Android rows show none,
   * as Material lists do.
   */
  disclosure?: boolean;
};

/**
 * One row of a {@link Section}: an icon, a title and subtitle, and a trailing view. Its text
 * follows the system text size, and at the largest sizes a trailing value moves under the title.
 */
export function ListItem(props: ListItemProps): ReactNode {
  const {
    title,
    subtitle,
    titleLines,
    subtitleLines,
    titleWeight,
    dimmed,
    strikethrough,
    icon,
    iconColor,
    leading,
    field,
    accessibilityLabel,
    accessibilityState,
    trailing,
    onPress,
    disclosure,
    layout,
    ...view
  } = props;
  const colors = useFormColors();
  const scaled = useScaledFontSize();
  const { fontScale } = useAccessibility();
  const ios = Platform.OS === "ios";
  const stacked = typeof trailing === "string" && fontScale >= STACKED_SCALE;
  const value =
    typeof trailing === "string" ? (
      <Text fontSize={scaled(metrics().trailing)} color={colors.secondary} iosRenderer="label">
        {trailing}
      </Text>
    ) : (
      trailing
    );
  const minHeight = subtitle === undefined && !stacked ? metrics().rowHeight : metrics().twoLineHeight;
  // A pressable row with nothing to press inside it is one element to VoiceOver and TalkBack.
  const plainTrailing = trailing === undefined || typeof trailing === "string";
  const label =
    accessibilityLabel ??
    ((onPress !== undefined || accessibilityState !== undefined) && plainTrailing && field === undefined
      ? [title, subtitle, typeof trailing === "string" ? trailing : undefined].filter(Boolean).join(", ")
      : "");
  const titleText = (
    <Text
      fontSize={scaled(metrics().title)}
      fontWeight={titleWeight ?? "regular"}
      color={dimmed === true ? colors.secondary : colors.text}
      // capabilities — begin
      strikethrough={strikethrough === true && gateCapability("strikethrough")}
      // capabilities — end
      // A title wraps unless titleLines is 1, which draws faster with Core Text on iOS.
      {...(titleLines === 1
        ? { numberOfLines: 1, ellipsizeMode: "tail" as const, iosRenderer: "core-text" as const }
        : {
            ...(titleLines === undefined ? {} : { numberOfLines: titleLines, ellipsizeMode: "tail" as const }),
            iosRenderer: "label" as const,
          })}
    >
      {title}
    </Text>
  );
  // A custom leading view: null and false mean none, so the icon (if any) shows inline instead.
  const customLeading = leading != null && leading !== false;
  const leadingNode = customLeading ? (
    leading
  ) : icon === undefined ? null : (
    <Icon
      icon={icon}
      size={metrics().icon}
      {...(iconColor !== undefined ? { color: iconColor } : ios ? {} : { color: colors.secondary })}
    />
  );
  // The height of the title's first line, which an icon centres on.
  const firstLine = Math.ceil(scaled(metrics().title) * 1.3);
  // An icon sits on the title's first line; a custom leading view (an avatar, a thumbnail) can be
  // any size, so it sits beside the whole text column, centred, as Contacts and Messages lay out rows.
  const inlineLeading = customLeading ? null : leadingNode;
  const outerLeading = field !== undefined || customLeading ? leadingNode : null;
  return (
    <NativeRow
      {...(view as SharedViewProps)}
      pressable={onPress !== undefined}
      onPress={useStableCallback(onPress)}
      accessibilityLabel={label}
      accessibilityState={accessibilityState ?? ""}
      accessibilityDisabled={false}
      layout={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: Math.max(minHeight, scaled(minHeight)),
        paddingHorizontal: 16,
        paddingVertical: 8,
        ...layout,
      }}
    >
      {outerLeading}
      {field !== undefined ? (
        <View layout={{ flexDirection: "column", flexGrow: 1, flexShrink: 1 }}>
          <InRowContext.Provider value="row">{field}</InRowContext.Provider>
        </View>
      ) : (
        <View layout={{ flexDirection: "column", flexGrow: 1, flexShrink: 1, gap: 2 }}>
          {inlineLeading === null ? (
            titleText
          ) : (
            // The leading view sits on the title's first line, as Reminders' circle and Material's
            // three-line list do, however many lines the title wraps to.
            <View layout={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
              <View layout={{ height: firstLine, justifyContent: "center" }}>{inlineLeading}</View>
              <View layout={{ flexShrink: 1, flexGrow: 1 }}>{titleText}</View>
            </View>
          )}
          {subtitle === undefined ? null : (
            <Text
              layout={inlineLeading === null ? undefined : { marginLeft: metrics().icon + 12 }}
              fontSize={scaled(metrics().subtitle)}
              color={colors.secondary}
              {...(subtitleLines === 1
                ? { numberOfLines: 1, ellipsizeMode: "tail" as const, iosRenderer: "core-text" as const }
                : {
                    ...(subtitleLines === undefined
                      ? {}
                      : { numberOfLines: subtitleLines, ellipsizeMode: "tail" as const }),
                    iosRenderer: "label" as const,
                  })}
            >
              {subtitle}
            </Text>
          )}
          {stacked ? value : null}
        </View>
      )}
      <InRowContext.Provider value="row">{stacked ? null : value}</InRowContext.Provider>
      {disclosure === true && ios ? <Icon icon="chevron.right" size={scaled(14)} color={colors.accent} /> : null}
    </NativeRow>
  );
}
