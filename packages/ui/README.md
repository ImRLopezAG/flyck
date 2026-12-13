# Adaptive layouts and gestures

`useAdaptiveLayout(minPaneWidth = 320)` subscribes to the current Nitro root. It returns
`width` and `height` in usable points, `landscape` and `expanded`. Safe insets and large
text reduce the space available for two panes. Apply safe-area padding in the screen shell.

```tsx
import { AdaptivePanes, SnapView } from "@flyck/ui";

<AdaptivePanes
  active={selectedPane}
  primary={search}
  detail={editor}
  focused={editingPane}
  focusTargets={{ primary: searchRef, detail: editorRef }}
/>;

<SnapView distance={96} open={open} onOpenChange={setOpen}>
  {handle}
</SnapView>;
```

## Native validation screen

Mount [WindowProbe](test/WindowProbe.tsx) inside a Flyck route on each platform. Each instance keeps its own
selection and focus refs. Keep field values above the panes because compact mode unmounts
the hidden subtree, removing its controls from accessibility traversal.

The probe uses the last edited field until submit. In an app, pass the pane containing
current keyboard focus and clear it when editing ends. Omit `focused` to leave focus
management to the host. A resize only transfers focus when its pane disappears.

1. Open two windows where supported. Edit Note with Search selected in a wide window.
   Rotate, then narrow just that window. Search should take focus and the other window
   should retain its selection. Widen and check the note value. Repeat with large text.
2. Drag horizontally, reverse during the spring and cancel a drag. Check that vertical
   scrolling remains available and cancellation restores the controlled position.
   Use an unscaled, stationary parent and reserve horizontal space for travel.
3. Turn on Reduce Motion during a spring. Check that the target applies immediately.
   With VoiceOver or TalkBack, use the labeled buttons. Drag recognition is disabled
   for screen readers and the inactive compact pane should be absent from traversal.
