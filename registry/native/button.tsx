import { Children, isValidElement } from "react";
import { ListItem, ProgressView } from "@flyck/ui";
import { useScaledFontSize, useAccessibility } from "flyck/kit";
import { Text, type ViewProps } from "nitro-ui-renderer";
import { ButtonFace } from "./layout";
import { useColors } from "./theme";

export const buttonSizes = {
  default: { height: 36, padding: 16, withIcon: 12, gap: 8 },
  xs: { height: 24, padding: 8, withIcon: 6, gap: 4 },
  sm: { height: 32, padding: 12, withIcon: 10, gap: 6 },
  lg: { height: 40, padding: 24, withIcon: 16, gap: 8 },
};

export interface ButtonProps extends Pick<ViewProps, "children" | "layout" | "style"> {
  variant?: "default" | "destructive" | "outline" | "secondary" | "ghost" | "link";
  size?: keyof typeof buttonSizes | "icon" | "icon-xs" | "icon-sm" | "icon-lg";
  onPress?: () => void;
  accessibilityLabel?: string;
  color?: string;
  selected?: boolean;
  disabled?: boolean;
  loading?: boolean;
  focused?: boolean;
  /** Reserve a larger touch area around the visible surface. */
  hitSize?: number;
}

export function Button({
  variant = "default",
  size = "default",
  children,
  onPress,
  accessibilityLabel,
  color,
  selected,
  disabled,
  loading,
  focused,
  hitSize = 44,
  layout,
  style,
}: ButtonProps) {
  const c = useColors();
  const scaled = useScaledFontSize();
  const { reduceMotion } = useAccessibility();
  const icon = size.startsWith("icon");
  const key = size === "icon" ? "default" : (size.replace("icon-", "") as keyof typeof buttonSizes);
  const { height, padding, withIcon, gap } = buttonSizes[key];
  const nodes = Children.toArray(children);
  const title =
    accessibilityLabel ?? nodes.filter((node) => typeof node === "string" || typeof node === "number").join(" ");
  const inactive = disabled || loading;
  const outline = variant === "outline";
  const [background, foreground] = {
    default: [c.primary, c.primaryForeground],
    destructive: [c.dark ? c.destructive + "99" : c.destructive, "#ffffff"],
    secondary: [c.secondary, c.secondaryForeground],
    outline: [c.dark ? "#ffffff0b" : c.background, c.foreground],
    ghost: ["#00000000", c.foreground],
    link: ["#00000000", c.primary],
  }[variant];
  const { flex, flexGrow, flexShrink, alignSelf, width, ...surface } = layout ?? {};
  const stretch = flex || flexGrow || width || alignSelf === "stretch";
  // ListItem owns the native press, cancellation, ripple and accessibility node.
  return (
    <ListItem
      title=""
      accessibilityLabel={[title, loading ? "Loading" : disabled ? "Disabled" : ""].filter(Boolean).join(", ")}
      accessibilityState={selected ? "selected" : undefined}
      onPress={inactive ? undefined : onPress}
      pressedStyle={
        inactive
          ? undefined
          : reduceMotion
            ? { opacity: 0.82, duration: 0 }
            : { opacity: 0.82, scale: 0.97, duration: 0.09 }
      }
      layout={{
        flex,
        flexGrow,
        flexShrink,
        width,
        alignSelf: alignSelf ?? "flex-start",
        minWidth: hitSize,
        minHeight: hitSize,
        paddingHorizontal: 0,
        paddingVertical: 0,
      }}
      field={
        <ButtonFace
          isUserInteractionEnabled={false}
          layout={{
            alignSelf: stretch ? "stretch" : "center",
            minHeight: height,
            minWidth: icon ? height : 0,
            gap,
            borderWidth: outline ? 1 : 0,
            paddingHorizontal: icon ? 0 : loading || nodes.some(isValidElement) ? withIcon : padding,
            ...surface,
          }}
          style={{
            background,
            cornerRadius: 8,
            opacity: inactive ? 0.5 : 1,
            borderColor: focused ? c.ring : c.dark ? c.input : c.border,
            boxShadow: focused
              ? [{ offsetX: 0, offsetY: 0, spreadDistance: 3, color: c.ring + "80" }]
              : outline
                ? [{ offsetX: 0, offsetY: 1, blurRadius: 2, color: "#0000000d" }]
                : [],
            ...style,
          }}
        >
          {loading && <ProgressView color={color ?? foreground} layout={{ width: 16, height: 16 }} />}
          {nodes.map((node, i) =>
            typeof node === "string" || typeof node === "number" ? (
              <Text
                key={i}
                iosRenderer="label"
                layout={{ flexShrink: 1 }}
                color={color ?? foreground}
                fontWeight="medium"
                fontSize={scaled(key === "xs" ? 12 : 14)}
                lineHeight={scaled(key === "xs" ? 16 : 20)}
              >
                {String(node)}
              </Text>
            ) : (
              node
            ),
          )}
        </ButtonFace>
      }
    />
  );
}
