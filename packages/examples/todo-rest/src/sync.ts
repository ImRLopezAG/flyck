import { useNetwork, useSyncStatus } from "flyck/state";
import { queryClient } from "./todos";
import { syncLine, type SyncLine } from "./logic";

/** The line under a list, from the network state and the queued-change counts flyck keeps. */
export function useSyncLine(): SyncLine {
  const network = useNetwork();
  const { pending, failed } = useSyncStatus();
  return syncLine({ online: network.isConnected, pending, failed });
}

/** Sends the changes that gave up again, in the order they were made. */
export function retryFailed() {
  const failed = queryClient
    .getMutationCache()
    .getAll()
    .filter((mutation) => mutation.state.status === "error")
    .sort((a, b) => a.state.submittedAt - b.state.submittedAt);
  for (const mutation of failed) void mutation.execute(mutation.state.variables).catch(() => {});
}
