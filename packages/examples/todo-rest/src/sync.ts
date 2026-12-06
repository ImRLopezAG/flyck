import { useSyncExternalStore } from "react";
import { useNetwork, useSyncStatus } from "nitro-router/state";
import { queryClient } from "./todos";
import { syncLine, type SyncLine } from "./logic";

// A change sent while online that the server refused is not part of nitro-router's offline queue,
// so `useSyncStatus` does not count it. The REST list's own failed changes are counted here.
const erroredTodoChanges = () =>
  String(
    queryClient
      .getMutationCache()
      .getAll()
      .filter((mutation) => mutation.options.mutationKey?.[0] === "todos" && mutation.state.status === "error").length,
  );

function useRefusedChanges(): number {
  const text = useSyncExternalStore(
    (change) => queryClient.getMutationCache().subscribe(change),
    erroredTodoChanges,
    erroredTodoChanges,
  );
  return Number(text);
}

/** The line under a list, from the network state and the queued-change counts nitro-router keeps. */
export function useSyncLine(): SyncLine {
  const network = useNetwork();
  const { pending, failed } = useSyncStatus();
  const refused = useRefusedChanges();
  return syncLine({ online: network.isConnected, pending, failed: failed + refused });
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
