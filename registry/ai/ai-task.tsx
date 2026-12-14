import { ProgressView } from "@flyck/ui";
import { Copy } from "./ai-common";
import { EventStatus, Trace, type PublicEvent } from "./ai-trace";
import { Stack } from "./layout";
import { Switch } from "./switch";
import { useColors } from "./theme";

export function Task({
  task,
  progress,
  events,
  checked,
  onCheckedChange,
}: {
  task: PublicEvent;
  progress?: number;
  events?: readonly PublicEvent[];
  checked?: boolean;
  onCheckedChange?: (id: string, checked: boolean) => void;
}) {
  const colors = useColors();
  const value = progress !== undefined && Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : undefined;
  return (
    <Stack>
      <Copy>{task.summary}</Copy>
      <EventStatus status={task.status} durationMs={task.durationMs} />
      {value !== undefined && (
        <>
          <ProgressView
            value={value}
            color={colors.primary}
            ios={{ variant: "linear" }}
            android={{ variant: "linear" }}
          />
          <Copy muted>{`${Math.round(value * 100)}% complete`}</Copy>
        </>
      )}
      {onCheckedChange && (
        <>
          <Copy>Marked complete locally</Copy>
          <Switch
            key={task.id}
            accessibilityLabel={`Mark ${task.summary} complete locally`}
            checked={checked}
            onCheckedChange={(next) => onCheckedChange(task.id, next)}
          />
        </>
      )}
      {events && <Trace events={events} />}
    </Stack>
  );
}
