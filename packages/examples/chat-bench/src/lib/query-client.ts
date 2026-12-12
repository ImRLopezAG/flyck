import { QueryClient } from "@tanstack/query-core";

// The app's one query client. In the router's context it turns on flyck's offline mutations,
// which the chats' outbox queues its sends through.
export const queryClient = new QueryClient();
// Mounted, the client follows the network: paused sends resume when it comes back, even before
// the router (which also mounts it) exists, as in device harnesses.
queryClient.mount();
