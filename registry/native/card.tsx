import { Children, isValidElement } from "react";
import { useScaledFontSize } from "flyck/kit";
import { Text, View, type ViewProps } from "nitro-ui-renderer";
import { CardFrame, CardInset, Row, Stack } from "./layout";
import { useColors } from "./theme";

export function Card({ layout, style, ...props }: ViewProps) {
  const c = useColors();
  return (
    <CardFrame
      {...props}
      layout={layout}
      style={{
        background: c.card,
        borderColor: c.border,
        boxShadow: [
          { offsetX: 0, offsetY: 1, blurRadius: 3, color: "#0000001a" },
          { offsetX: 0, offsetY: 1, blurRadius: 2, spreadDistance: -1, color: "#0000001a" },
        ],
        ...style,
      }}
    />
  );
}

export function CardHeader({ children, layout, ...props }: ViewProps) {
  const nodes = Children.toArray(children);
  const action = nodes.find((node) => isValidElement(node) && node.type === CardAction);
  return (
    <Row {...props} layout={{ paddingHorizontal: 24, alignItems: "flex-start", ...layout }}>
      <Stack layout={{ flex: 1 }}>{nodes.filter((node) => node !== action)}</Stack>
      {action}
    </Row>
  );
}

export function CardAction(props: ViewProps) {
  return <View {...props} />;
}

export function CardTitle({ children }: { children: string }) {
  const scaled = useScaledFontSize();
  return (
    <Text
      iosRenderer="label"
      color={useColors().cardForeground}
      fontSize={scaled(16)}
      fontWeight="semibold"
      lineHeight={scaled(16)}
    >
      {children}
    </Text>
  );
}

export function CardDescription({ children }: { children: string }) {
  const scaled = useScaledFontSize();
  return (
    <Text iosRenderer="label" color={useColors().mutedForeground} fontSize={scaled(14)} lineHeight={scaled(20)}>
      {children}
    </Text>
  );
}

export function CardContent(props: ViewProps) {
  return <CardInset {...props} />;
}

export function CardFooter({ layout, ...props }: ViewProps) {
  return <Row {...props} layout={{ paddingHorizontal: 24, gap: 0, ...layout }} />;
}
