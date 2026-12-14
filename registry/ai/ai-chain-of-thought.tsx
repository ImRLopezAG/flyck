import { Copy } from "./ai-common";
import { Trace, type PublicEvent } from "./ai-trace";
import { Stack } from "./layout";

/** Supply only user-visible steps. Never pass raw provider events. */
export function ChainOfThought({
  publicSummary,
  publicSteps,
}: {
  publicSummary?: string;
  publicSteps: readonly PublicEvent[];
}) {
  return (
    <Stack>
      {publicSummary && <Copy>{publicSummary}</Copy>}
      <Trace title="Public steps" events={publicSteps} />
    </Stack>
  );
}
