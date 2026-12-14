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

### Native playground

In the development overlay, open **Tools → Design → Playground**. Edit the card title, tap Save or Remove, and try disabling the button. Switch between light and dark to edit each palette independently. Enter six-digit hex colors such as `#3154CB`. Incomplete colors keep the last valid preview. Tap the spacing and radius rows to cycle the shared scales.

The editable output is a complete Flyck theme. Long-press inside it and choose **Select All → Copy**, then paste into your app’s `src/theme.ts` or merge with an existing theme. Read the generated scales through `useTheme().tokens.spacing.md` and `useTheme().tokens.radius.md`. Theme changes regenerate the output and replace manual edits. Copy before switching tools or closing the overlay. The playground starts with sample colors and never modifies the running app or writes files.

No example imports or clipboard module are required. On iOS and Android, verify keyboard clearance, native selection and copying, and pasted colors on a device.
