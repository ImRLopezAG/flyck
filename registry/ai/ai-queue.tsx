import { List } from "@flyck/ui";
import { Copy } from "./ai-common";
import { Button } from "./button";
import { Row, Stack } from "./layout";
import { EventStatus, type PublicEvent } from "./ai-trace";

export function Queue({
  items,
  height = 300,
  onCancel,
  onMove,
  onRetry,
}: {
  items: readonly PublicEvent[];
  height?: number;
  onCancel?: (id: string) => void;
  onMove?: (id: string, direction: "up" | "down") => void;
  onRetry?: (id: string) => void;
}) {
  return (
    <List<PublicEvent>
      layout={{ flex: 0, height, minHeight: height, maxHeight: height }}
      data={items}
      keyExtractor={(item) => item.id}
      extraData={[onCancel, onMove, onRetry]}
      ListEmptyComponent={<Copy muted>Queue is empty</Copy>}
      renderItem={({ item, index }) => (
        <Stack key={item.id} layout={{ paddingVertical: 8 }}>
          <Copy>{item.summary}</Copy>
          <EventStatus status={item.status} durationMs={item.durationMs} />
          <Row layout={{ flexWrap: "wrap" }}>
            {item.status === "pending" &&
              onMove &&
              (["up", "down"] as const).map((direction) => (
                <Button
                  key={direction}
                  variant="outline"
                  size="sm"
                  disabled={items[index + (direction === "up" ? -1 : 1)]?.status !== "pending"}
                  accessibilityLabel={`Move ${item.summary} ${direction}`}
                  onPress={() => onMove(item.id, direction)}
                >{`Move ${direction}`}</Button>
              ))}
            {(item.status === "pending" || item.status === "running") && onCancel && (
              <Button
                size="sm"
                variant="ghost"
                accessibilityLabel={`Cancel ${item.summary}`}
                onPress={() => onCancel(item.id)}
              >
                Cancel
              </Button>
            )}
            {item.status === "failed" && onRetry && (
              <Button
                size="sm"
                variant="outline"
                accessibilityLabel={`Retry ${item.summary}`}
                onPress={() => onRetry(item.id)}
              >
                Retry
              </Button>
            )}
          </Row>
        </Stack>
      )}
    />
  );
}
