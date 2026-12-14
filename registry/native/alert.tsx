import type { ReactNode } from "react";
import type { ViewProps } from "nitro-ui-renderer";
import { Row, Stack } from "./layout";
import { Typography } from "./typography";
import { useColors } from "./theme";

export function Alert({
  title,
  description,
  variant = "default",
  icon,
  action,
  children,
  style,
  layout,
  ...props
}: ViewProps & {
  title: string;
  description?: string;
  variant?: "default" | "destructive";
  icon?: ReactNode;
  action?: ReactNode;
}) {
  const c = useColors();
  const destructive = variant === "destructive";
  return (
    <Row
      {...props}
      layout={{
        borderWidth: 1,
        paddingHorizontal: 16,
        paddingVertical: 12,
        alignItems: "flex-start",
        gap: 12,
        ...layout,
      }}
      style={{ background: c.card, borderColor: c.border, cornerRadius: 10, ...style }}
    >
      {icon}
      <Stack layout={{ flex: 1, gap: 4 }}>
        <Typography variant="small" color={destructive ? c.destructive : c.cardForeground}>
          {title}
        </Typography>
        {description && (
          <Typography variant="muted" color={destructive ? c.destructive : c.mutedForeground}>
            {description}
          </Typography>
        )}
        {children}
      </Stack>
      {action}
    </Row>
  );
}
