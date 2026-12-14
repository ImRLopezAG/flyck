## Correlating development activity

Use the router from your app to inspect recent activity locally, even when the panel is closed.

```ts
import { observeCorrelations } from "@flyck/devtools";

const timeline = observeCorrelations(router);
try {
  await router.navigate({ to: "/" });
  const navigation = timeline.snapshot().findLast((span) => span.kind === "navigate");
  if (navigation) console.log(timeline.inferredOverlaps(navigation.id));
} finally {
  timeline.stop();
}
```

The observer subscribes to DevTools navigation events and kit perf samples and shares the fetch profiler. It opens no socket. Release builds return an empty observer. Stop clears the buffer and releases subscriptions. Snapshots already taken remain with the caller.

Each snapshot contains only a numeric ID, kind and epoch millisecond bounds in arrival order. The buffer keeps the latest 256 arrivals by default (pass 1–1024 as the second argument). Negative IDs identify router events, including redirects and missing routes. Kit navigation, network, database query, React render and native display callback samples use process sequence IDs. Repeat IDs are ignored while retained. Windows share kit activity, so an overlap can involve another window. A router event and a kit navigation can describe the same transition.

Overlaps include touching endpoints and are inferred from timing alone. Router timestamps mark the start. Kit timestamps mark recording, so subtracting the measured duration estimates the start. Delivery delay, wall clock changes and interrupted React work can skew these estimates. Native frames summarize callback intervals where supported. They cannot establish presentation or GPU time. There is no cross-process alignment.
