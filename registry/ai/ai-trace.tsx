import { List } from "@flyck/ui";
import { Copy, Disclosure } from "./ai-common";
import { Stack } from "./layout";

export interface PublicEvent {
  id: string;
  summary: string;
  status: "pending" | "running" | "completed" | "failed" | "cancelled";
  durationMs?: number;
}

export function EventStatus({ status, durationMs }: Pick<PublicEvent, "status" | "durationMs">) {
  const elapsed = durationMs !== undefined && Number.isFinite(durationMs) && durationMs >= 0;
  return <Copy muted>{elapsed ? `${status} · ${Math.round(durationMs)} ms` : status}</Copy>;
}

export function Trace({
  events,
  title = "Activity",
  height = 240,
}: {
  events: readonly PublicEvent[];
  title?: string;
  height?: number;
}) {
  return (
    <Disclosure title={`${title} (${events.length})`}>
      <List<PublicEvent>
        layout={{ flex: 0, height, minHeight: height, maxHeight: height }}
        data={events}
        keyExtractor={(event) => event.id}
        ListEmptyComponent={<Copy muted>No activity</Copy>}
        renderItem={({ item }) => (
          <Stack key={item.id} layout={{ paddingVertical: 8, gap: 4 }}>
            <Copy>{item.summary}</Copy>
            <EventStatus status={item.status} durationMs={item.durationMs} />
          </Stack>
        )}
      />
    </Disclosure>
  );
}
