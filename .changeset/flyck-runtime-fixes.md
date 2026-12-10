---
"flyck": patch
---

Runtime fixes: a malformed `flyck-source` marker no longer breaks launch; a throwing a11y option or outlet listener no longer skips other listeners; the Android dynamic palette refreshes on foreground and themed components share one subscription without needless re-renders; the offline queue saves only on queue changes, skips writes it can't serialise, and `cancelOfflineMutation` accepts an `offlineMutationId`; Query focus follows every window; a failed secure-screen request is retried; an image intro without `minDurationMs` no longer holds the splash to its cap; a failed first load no longer stalls the splash; later windows don't replay the cold-start splash; `toast.variant` evaluates `__root`'s toast option once; the default text colour retry is bounded; auth observers aren't re-notified across loading; the splash survives StrictMode and Fast Refresh; and a closed window's state is forgotten and primary passes to the next one.
