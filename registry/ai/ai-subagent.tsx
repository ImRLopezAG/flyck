import { Copy } from "./ai-common";
import { Trace, EventStatus, type PublicEvent } from "./ai-trace";
import { Stack } from "./layout";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "./sheet";

export interface Actor extends PublicEvent {
  events: readonly PublicEvent[];
}

export function Subagent({ actors }: { actors: readonly Actor[] }) {
  return (
    <Stack>
      {actors.map((actor) => (
        <Sheet key={actor.id}>
          <SheetTrigger variant="outline" accessibilityLabel={`View activity for ${actor.summary}`}>
            {actor.summary}
          </SheetTrigger>
          <EventStatus status={actor.status} durationMs={actor.durationMs} />
          <SheetContent side="bottom">
            <SheetHeader>
              <SheetTitle>{actor.summary}</SheetTitle>
              <Copy muted>{actor.id}</Copy>
              <EventStatus status={actor.status} durationMs={actor.durationMs} />
            </SheetHeader>
            <Trace events={actor.events} />
          </SheetContent>
        </Sheet>
      ))}
    </Stack>
  );
}
