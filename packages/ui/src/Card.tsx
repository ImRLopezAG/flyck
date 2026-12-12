import { Platform } from "nitro-ui-core";
import { TapGestureRecognizer, Text, View, useColorScheme, type SharedViewProps } from "nitro-ui-renderer";
import { useContext, useMemo, useRef, type ReactNode } from "react";
import { nativeSystemColors, useOptionalTheme, useScaledFontSize } from "flyck/kit";
import { rgba, useMaterialTheme } from "./base/materialTheme";
import { useStableCallback } from "./base/controlled";
import { NativeCard } from "./android/native";
import { GroupedBackgroundContext } from "./rowContext";

/** Props a card has on both platforms. */
export interface CardOptions {
  /** A heading above the content: GroupBox's label on iOS, a title-medium line on Android. */
  title?: string;
  /** The fill; the platform's grouped container colour by default. */
  containerColor?: string;
  /** Corner radius; 8 on iOS as SwiftUI's GroupBox, the MaterialTheme's medium shape (12dp) on Android. */
  radius?: number;
  /** Makes the card tappable; Android shows a ripple. */
  onPress?: () => void;
}

/** Android options; they win over the shared props. */
export interface AndroidCardOptions extends CardOptions {
  /** Material 3's card styles; defaults to `elevated`. */
  variant?: "elevated" | "filled" | "outlined";
  /** An outline colour; gives any variant a 1dp outline. */
  strokeColor?: string;
  /** Shadow elevation in dp. */
  elevation?: number;
}

/** Props for a {@link Card}; `ios` and `android` win over the shared props. */
export type CardProps = SharedViewProps &
  CardOptions & {
    ios?: Partial<CardOptions>;
    android?: AndroidCardOptions;
    children?: ReactNode;
  };

/**
 * Related content grouped on a rounded container, inset by 16: a GroupBox on iOS (a secondary
 * system background with a headline label) and a Material 3 card on Android.
 */
export function Card(props: CardProps): ReactNode {
  const { ios, android, title, children, layout, ...rest } = props;
  const content = (
    <>
      {title === undefined ? null : <CardTitle title={title} />}
      {children}
    </>
  );
  const padded = { flexDirection: "column", gap: 8, padding: 16, ...layout } as const;
  if (Platform.OS === "android")
    return (
      <MaterialCard {...rest} {...android} layout={padded}>
        {content}
      </MaterialCard>
    );
  return (
    <GroupBoxCard {...rest} {...ios} layout={padded}>
      {content}
    </GroupBoxCard>
  );
}

/** {@link Card} under SwiftUI's name. */
export const GroupBox = Card;

/** Props for a {@link GroupBox}. */
export type GroupBoxProps = CardProps;

function CardTitle({ title }: { title: string }): ReactNode {
  const scaled = useScaledFontSize();
  const text = useOptionalTheme()?.colors.text;
  const ios = Platform.OS === "ios";
  return (
    <Text
      fontSize={scaled(ios ? 17 : 16)}
      fontWeight={ios ? "semibold" : "medium"}
      iosRenderer="label"
      {...(text === undefined ? {} : { color: text })}
    >
      {title}
    </Text>
  );
}

/** iOS's GroupBox fills, used only without the native module, as in Node tests. */
const IOS_GROUP_FILL = {
  secondarySystemBackground: { light: "#F2F2F7", dark: "#1C1C1E" },
  secondarySystemGroupedBackground: { light: "#FFFFFF", dark: "#1C1C1E" },
} as const;

function GroupBoxCard(props: SharedViewProps & Omit<CardOptions, "title"> & { children?: ReactNode }): ReactNode {
  const { containerColor, radius, onPress, style, children, ...view } = props;
  const dark = useColorScheme() === "dark";
  // On a Form's grouped background the box takes the grouped card colour, or it would vanish.
  const role = useContext(GroupedBackgroundContext) ? "secondarySystemGroupedBackground" : "secondarySystemBackground";
  const fill = containerColor ?? nativeSystemColors([role], dark)?.[0] ?? IOS_GROUP_FILL[role][dark ? "dark" : "light"];
  const latest = useRef(onPress);
  latest.current = onPress;
  const pressable = onPress !== undefined;
  const gestures = useMemo(() => {
    if (!pressable) return undefined;
    const tap = new TapGestureRecognizer();
    tap.onTap = () => latest.current?.();
    return [tap];
  }, [pressable]);
  return (
    <View
      {...view}
      {...(gestures === undefined ? {} : { gestureRecognizers: gestures })}
      style={{ background: fill, cornerRadius: radius ?? 8, ...style }}
    >
      {children}
    </View>
  );
}

/** Props for a {@link MaterialCard}, `@flyck/ui/android`'s Card. */
export interface MaterialCardProps extends SharedViewProps {
  /** Defaults to `elevated`. */
  variant?: "elevated" | "filled" | "outlined";
  containerColor?: string;
  /** An outline colour; gives any variant a 1dp outline. */
  strokeColor?: string;
  /** Corner radius in dp; the MaterialTheme's medium shape by default. */
  radius?: number;
  /** Shadow elevation in dp. */
  elevation?: number;
  /** Makes the card tappable, with a ripple. */
  onPress?: () => void;
  children?: ReactNode;
}

/** A MaterialCardView holding its children, without the shared Card's title and inset. */
export function MaterialCard(props: MaterialCardProps): ReactNode {
  const { variant, containerColor, strokeColor, radius, elevation, onPress, ...view } = props;
  const theme = useMaterialTheme();
  const kind = variant ?? "elevated";
  const themed = kind === "filled" ? theme.colors.surfaceContainer : theme.colors.surface;
  return (
    <NativeCard
      {...view}
      variant={kind}
      containerColor={rgba(containerColor ?? themed)}
      strokeColor={rgba(strokeColor ?? (kind === "outlined" ? theme.colors.outline : undefined))}
      shapeRadius={radius ?? theme.shapes.medium ?? -1}
      shadowElevation={elevation ?? -1}
      pressable={onPress !== undefined}
      onPress={useStableCallback(onPress)}
    />
  );
}
