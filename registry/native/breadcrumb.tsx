import { Fragment } from "react";
import { Menu, useAdaptiveLayout } from "@flyck/ui";
import { Button } from "./button";
import { Row } from "./layout";
import { useDirectionalLayout } from "./direction";
import { Typography } from "./typography";
import { useColors } from "./theme";

export type BreadcrumbItem = { id: string; title: string; onPress: () => void };

export function Breadcrumb({ ancestors, current }: { ancestors: readonly BreadcrumbItem[]; current: string }) {
  const { expanded } = useAdaptiveLayout();
  const c = useColors();
  const { flexDirection, next } = useDirectionalLayout();
  const visible = ancestors.slice(0, expanded ? 4 : 1);
  const hidden = ancestors.slice(visible.length);
  return (
    <Row layout={{ flexDirection, flexWrap: "wrap", gap: 4 }}>
      {visible.map(({ id, title, onPress }) => (
        <Fragment key={id}>
          <Button
            variant="ghost"
            size="sm"
            color={c.mutedForeground}
            onPress={onPress}
            layout={{ paddingHorizontal: 4, flexShrink: 1 }}
          >
            {title}
          </Button>
          <Typography variant="muted">{next}</Typography>
        </Fragment>
      ))}
      {hidden.length > 0 && (
        <>
          <Menu
            title="More"
            items={hidden.map(({ title, onPress }) => ({ title, onPress }))}
            layout={{ minHeight: 44, minWidth: 44 }}
          />
          <Typography variant="muted">{next}</Typography>
        </>
      )}
      <Typography variant="small" layout={{ flexShrink: 1 }}>
        {current}
      </Typography>
    </Row>
  );
}
