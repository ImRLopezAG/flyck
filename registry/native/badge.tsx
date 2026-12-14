import { Children } from "react";
import { useScaledFontSize } from "flyck/kit";
import { Text, type ViewProps } from "nitro-ui-renderer";
import { Row } from "./layout";
import { useColors } from "./theme";

export function Badge({
  variant = "default",
  children,
  layout,
  style,
  ...props
}: ViewProps & {
  variant?: "default" | "destructive" | "outline" | "secondary" | "ghost" | "link";
}) {
  const c = useColors();
  const scaled = useScaledFontSize();
  const [background, foreground] = {
    default: [c.primary, c.primaryForeground],
    secondary: [c.secondary, c.secondaryForeground],
    destructive: [c.dark ? c.destructive + "99" : c.destructive, "#ffffff"],
    outline: ["#00000000", c.foreground],
    ghost: ["#00000000", c.foreground],
    link: ["#00000000", c.primary],
  }[variant];
  return (
    <Row
      {...props}
      layout={{
        alignSelf: "flex-start",
        justifyContent: "center",
        gap: 4,
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderWidth: 1,
        ...layout,
      }}
      style={{ cornerRadius: 99, background, borderColor: variant === "outline" ? c.border : "#00000000", ...style }}
    >
      {Children.map(children, (child) =>
        typeof child === "string" || typeof child === "number" ? (
          <Text
            iosRenderer="label"
            color={foreground}
            fontSize={scaled(12)}
            lineHeight={scaled(16)}
            fontWeight="medium"
          >
            {String(child)}
          </Text>
        ) : (
          child
        ),
      )}
    </Row>
  );
}
