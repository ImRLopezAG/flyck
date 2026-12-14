import type { ReactNode } from "react";
import type { ViewProps } from "nitro-ui-renderer";
import { Stack } from "./layout";
import { Typography } from "./typography";
import { useColors } from "./theme";

export function Empty({
  title,
  description,
  media,
  action,
  children,
  layout,
  style,
  ...props
}: ViewProps & { title: string; description?: string; media?: ReactNode; action?: ReactNode }) {
  const c = useColors();
  return (
    <Stack
      {...props}
      layout={{ padding: 24, alignItems: "center", gap: 16, ...layout }}
      style={{ cornerRadius: 12, borderColor: c.border, ...style }}
    >
      {media}
      <Stack layout={{ gap: 6, maxWidth: 384 }}>
        <Typography variant="large" textAlign="center">
          {title}
        </Typography>
        {description && (
          <Typography variant="muted" textAlign="center">
            {description}
          </Typography>
        )}
      </Stack>
      {children}
      {action}
    </Stack>
  );
}
