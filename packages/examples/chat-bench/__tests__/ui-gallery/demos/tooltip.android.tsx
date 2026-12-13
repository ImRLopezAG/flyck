import { Tooltip } from "@flyck/ui/android";
import { IconButton } from "@flyck/ui";

export function TooltipDemo() {
  return (
    <Tooltip text="Start a video call">
      <IconButton title="Video call" icon="videocam" />
    </Tooltip>
  );
}
