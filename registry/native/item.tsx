import type { ReactNode } from "react";
import type { ViewProps } from "nitro-ui-renderer";
import { Row, Stack } from "./layout";
import { Typography } from "./typography";
import { useColors } from "./theme";

export function Item({
  title,
  description,
  media,
  actions,
  children,
  variant = "default",
  size = "default",
  layout,
  style,
  ...props
}: ViewProps & {
  title: string;
  description?: string;
  media?: ReactNode;
  actions?: ReactNode;
  variant?: "default" | "muted" | "outline";
  size?: "default" | "sm";
}) {
  const c = useColors();
  const space = size === "sm" ? 12 : 16;
  return (
    <Row
      {...props}
      layout={{ padding: space, gap: space, borderWidth: variant === "outline" ? 1 : 0, ...layout }}
      style={{
        cornerRadius: 10,
        borderColor: c.border,
        background: variant === "muted" ? c.muted : "#00000000",
        ...style,
      }}
    >
      {media}
      <Stack layout={{ flex: 1, gap: 4 }}>
        <Typography variant="small">{title}</Typography>
        {description && <Typography variant="muted">{description}</Typography>}
        {children}
      </Stack>
      {actions}
    </Row>
  );
}
