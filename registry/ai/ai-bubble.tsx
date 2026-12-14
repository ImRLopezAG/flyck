import type { ReactNode } from "react";
import { Button } from "./button";
import { Row, Stack } from "./layout";
import { useColors } from "./theme";
import { Copy } from "./ai-common";

export interface BubbleProps {
  children: ReactNode;
  outgoing?: boolean;
  /** Group consecutive messages from the same sender. */
  grouped?: boolean;
  variant?: "plain" | "filled" | "outline";
  reactions?: readonly { id: string; label: string; count: number; selected?: boolean }[];
  onReact?: (id: string) => void;
  /** Store disclosure state by message ID when using a recycling list. */
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
}

export function Bubble({
  children,
  outgoing,
  grouped,
  variant = outgoing ? "filled" : "plain",
  reactions,
  onReact,
  collapsed,
  onCollapsedChange,
}: BubbleProps) {
  const colors = useColors();
  return (
    <Stack layout={{ alignSelf: outgoing ? "flex-end" : "flex-start", maxWidth: "100%", marginTop: grouped ? 2 : 8 }}>
      <Stack
        layout={{ padding: variant === "plain" ? 0 : 12, borderWidth: variant === "outline" ? 1 : 0 }}
        style={{
          background: variant === "filled" ? colors.secondary : "#00000000",
          borderColor: colors.border,
          cornerRadius: 14,
        }}
      >
        {!collapsed && (typeof children === "string" ? <Copy>{children}</Copy> : children)}
        {onCollapsedChange && (
          <Button variant="link" size="sm" onPress={() => onCollapsedChange(!collapsed)}>
            {collapsed ? "Show message" : "Collapse message"}
          </Button>
        )}
      </Stack>
      {!!reactions?.length && (
        <Row layout={{ flexWrap: "wrap" }}>
          {reactions.map(({ id, label, count, selected }) => (
            <Button
              key={id}
              selected={selected}
              disabled={!onReact}
              variant={selected ? "secondary" : "outline"}
              size="xs"
              onPress={() => onReact?.(id)}
            >{`${label} ${count}`}</Button>
          ))}
        </Row>
      )}
    </Stack>
  );
}
