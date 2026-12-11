---
title: Taps under the native navigation bar do nothing (not an iOS 27 tab overlay)
date: 2026-12-04
category: ui-bugs
module: nitro-ui-navigation screens (flyck native stacks; first seen in sync-lab, now chat-bench's lab)
problem_type: ui_bug
component: frontend_stimulus
symptoms:
  - "A button near the top of a screen inside a native stack never responds to taps"
  - "Seen first in a stack nested in a tab, so it looked like an iOS 27 overlay over tab stacks"
root_cause: logic_error
resolution_type: code_fix
severity: medium
retire_when: Nitro UI stack screens start their content below the navigation bar by default; check a button at y≈20 in a plain Stack screen.
tags: [nitro-ui, ios, navigation-bar, safe-area, hit-testing]
---

# Taps under the native navigation bar do nothing

## Problem

Buttons at the top of a screen in a nitro-ui-navigation stack ignore taps. During the history-sync prototype this was recorded as "a full-height `_UIFloatingBarContainerView` over stacks nested in tabs on iOS 27" and planned as a nitro-ui-navigation patch.

## Symptoms

- The top button of a screen gets no taps; buttons lower on the same screen work.
- It happens in a plain root stack too, not only in stacks nested in tabs.

## What Didn't Work

- Treating it as a tabs-specific iOS 27 overlay. A minimal app with plain nitro-ui-navigation (Tab > Stack, no router) shows a button at y=20 receiving 0 taps while a button at y=371 in the same screen receives them. The tab bar is unaffected. That rules out a full-height overlay.

## Solution

Nitro UI lays screen content out from the top of the screen, under the translucent navigation bar, and the bar takes the touches in its own area. Pad screen content by the safe-area top inset:

```tsx
import { useSafeAreaInsets, View } from "nitro-ui-renderer";

export function Screen({ children }) {
  const insets = useSafeAreaInsets();
  return <View layout={{ flex: 1, paddingTop: insets.top + 16, paddingHorizontal: 16 }}>{children}</View>;
}
```

`packages/examples/chat-bench/__tests__/lab/fixtures/components/Screen.tsx` is this wrapper (it was sync-lab's, before the example apps were folded into chat-bench).

## Why This Works

`useSafeAreaInsets().top` includes the navigation bar's height inside a stack screen, so content starts below the bar, where touches reach it. React Navigation apps handle the same edge-to-edge layout the same way.

## Prevention

- Before attributing a dead tap to the OS or a navigator, read the element frames (`agent-device snapshot --json`) and compare them with the navigation bar's frame.
- Example and docs screens should use a safe-area screen wrapper.
- Record the evidence next to the claim: `/tmp/nitro-router-evidence/part2/u7-overlay-repro.txt` holds the repro.

## Related Issues

- Plan risk "iOS 27 tap-blocking overlay" and U7's execution note in `docs/plans/2026-12-03-2317-feat-nitro-router-plan.md`; no nitro-ui-navigation patch or upstream PR is needed for it.
