import { TapGestureRecognizer, Text, View, type SharedViewProps, type ViewProps } from "nitro-ui-renderer";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Platform } from "nitro-ui-core";
import { useOptionalTheme, useScaledFontSize } from "flyck/kit";
import { Icon } from "./Icon";
import { Section, type SectionProps } from "./Form";
import { useControlTint } from "./base/controls";
import { NativeDisclosure } from "./ios/native";

/** Props for a {@link DisclosureHeader}. */
export type DisclosureHeaderProps = Omit<SharedViewProps, "children"> & {
  title: string;
  /** Whether the group under it is open: the chevron points up when it is. */
  expanded: boolean;
  /** Called with the new state when the header is tapped. */
  onToggle: (expanded: boolean) => void;
  /** The title's size; 17 by default, as a grouped list's emphasised header. */
  size?: number;
};

/**
 * A tappable group header with a chevron that opens and closes the rows under it, as Updates'
 * Recent, Viewed and Hidden groups do.
 */
export function DisclosureHeader({ title, expanded, onToggle, size = 17, layout, ...view }: DisclosureHeaderProps) {
  const theme = useOptionalTheme();
  const scaled = useScaledFontSize();
  const latest = useRef({ expanded, onToggle });
  latest.current = { expanded, onToggle };
  const gestures = useMemo(() => {
    const tap = new TapGestureRecognizer();
    tap.onTap = () => latest.current.onToggle(!latest.current.expanded);
    return [tap];
  }, []);
  const text = theme?.colors.text ?? (Platform.OS === "ios" ? "#000000" : "#1D1B20");
  const secondary = theme?.colors.secondaryText ?? "#8E8E93";
  return (
    <View
      {...view}
      gestureRecognizers={gestures}
      layout={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 8, ...layout }}
    >
      <Text
        layout={{ flexGrow: 1, flexShrink: 1 }}
        fontSize={scaled(size)}
        fontWeight="semibold"
        color={text}
        numberOfLines={1}
        iosRenderer="core-text"
      >
        {title}
      </Text>
      <Icon
        icon={
          expanded ? { ios: "chevron.up", android: "expand_less" } : { ios: "chevron.down", android: "expand_more" }
        }
        size={16}
        color={secondary}
        accessibilityLabel={expanded ? `${title}, expanded` : `${title}, collapsed`}
      />
    </View>
  );
}

/** Props for a {@link CollapsibleSection}. */
export type CollapsibleSectionProps = Omit<SectionProps, "header"> & {
  title: string;
  expanded: boolean;
  onToggle: (expanded: boolean) => void;
};

/**
 * A {@link Section} under a {@link DisclosureHeader}: its rows show only while it is expanded.
 * The open state is the app's, so it can live in a store and survive the screen.
 */
export function CollapsibleSection({ title, expanded, onToggle, children, ...section }: CollapsibleSectionProps) {
  return (
    <View layout={{ flexDirection: "column", gap: 2 }}>
      <DisclosureHeader title={title} expanded={expanded} onToggle={onToggle} layout={{ paddingHorizontal: 4 }} />
      {expanded ? <Section {...section}>{children}</Section> : null}
    </View>
  );
}

/** Props for a {@link Collapsible}. */
export type CollapsibleProps = ViewProps & {
  title: string;
  /** Whether the content shows; without it the group keeps its own state, starting closed. */
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  children?: ReactNode;
};

/**
 * A title row that shows or hides its children: SwiftUI's DisclosureGroup on iOS (a chevron in the
 * accent colour that turns, over indented content) and Material's expandable row on Android (an
 * expand icon at the row's end).
 */
export function Collapsible(props: CollapsibleProps): ReactNode {
  const { title, expanded, onExpandedChange, children, ...view } = props;
  const [own, setOwn] = useState(false);
  const shown = expanded ?? own;
  const tintColor = useControlTint();
  const toggle = (next: boolean) => {
    setOwn(next);
    onExpandedChange?.(next);
  };
  const ios = Platform.OS === "ios";
  return (
    <View {...view}>
      {ios ? (
        <NativeDisclosure title={title} expanded={shown} tintColor={tintColor} onToggle={toggle} />
      ) : (
        <DisclosureHeader
          title={title}
          expanded={shown}
          onToggle={toggle}
          size={16}
          layout={{ paddingHorizontal: 0, minHeight: 48 }}
        />
      )}
      {shown ? <View layout={{ paddingLeft: ios ? 16 : 0 }}>{children}</View> : null}
    </View>
  );
}

/** {@link Collapsible} under SwiftUI's name. */
export const DisclosureGroup = Collapsible;

/** Props for a {@link DisclosureGroup}. */
export type DisclosureGroupProps = CollapsibleProps;
