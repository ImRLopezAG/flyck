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

## Text transfer and hardware input

Mount [TransferProbe](test/TransferProbe.tsx) in a route to try a plain-text source and an inbox.
Drag the sample onto the inbox, then drag in plain text from another app. A drop copies text.
Treat incoming text as untrusted data. Only expose text that can safely leave the app.

```tsx
import { useState } from "react";
import { Button, InputRegion, Label } from "@flyck/ui";

export function Inbox() {
  const [text, setText] = useState("");
  const clear = () => setText("");
  return (
    <InputRegion
      layout={{ padding: 16 }}
      dragText={text || undefined}
      onDropText={setText}
      shortcuts={[{ key: "k", shift: true, onPress: clear }]}
    >
      <Label title={text || "Drop text here"} />
      <Button title="Clear" onPress={clear} />
    </InputRegion>
  );
}
```

Tap the region outside a control to focus it. The example uses Command-Shift-K on iOS and
Ctrl-Shift-K on Android. Use a single ASCII letter or digit. Set `primary: false` to omit
Command or Ctrl and use `alt` for Option or Alt. The OS may reserve combinations.
Keep a visible button for users without a keyboard. Use `onHoverChange` for additional
pointer feedback and keep the action available by touch. Setting `disabled` on the region
leaves its child controls interactive.

## Adaptive navigation

Mount [WorkspaceProbe](test/WorkspaceProbe.tsx) in a full-window route with safe-area padding.
Drop text into the inbox, then resize the window. The same content stays mounted while the
navigation changes. Choose Help, resize again and check that Help stays selected.

```tsx
import { useState } from "react";
import { AdaptiveNavigation, Label } from "@flyck/ui";

const pages = [
  { key: "notes", title: "Notes" },
  { key: "saved", title: "Saved" },
];

export function Notebook() {
  const [page, select] = useState("notes");
  return (
    <AdaptiveNavigation title="Notebook" destinations={pages} selectedKey={page} onSelect={select}>
      <Label title={page === "notes" ? "All notes" : "Saved notes"} />
    </AdaptiveNavigation>
  );
}
```

Give every destination a unique, nonempty key. For routed content derive `selectedKey` from the
current route and use your public navigation callback in `onSelect`. The native selection
changes when the app updates the key. Store drafts above any children you replace on selection.

In automatic mode iOS uses a sidebar when it can leave `minContentWidth` (360 points by default)
for content. Android uses a navigation rail at intermediate widths and a sidebar in wide windows.
Font scale raises the thresholds. Compact windows use a bottom bar. You can request `bar`,
`rail` or `sidebar` explicitly. A bar with more than five destinations, a rail with more than
seven, or any rail on iOS falls back to a sidebar. Prefer five or fewer items on small screens.

Android uses Jetpack WindowManager from the UI package's Gradle script. A half-open or separating
fold gives `useAdaptiveLayout()` a `book` or `tabletop` posture and hinge bounds in usable points.
`AdaptivePanes` leaves the hinge empty, placing the primary pane on the left or top. Use it at
the safe-area origin or directly inside adaptive navigation. Arbitrary offsets and additional
padding between the shell and panes are not measured. Test folding without resizing, rotating
and unfolding with a draft open. The default compact layout unmounts inactive content.
`keepMounted` preserves local state by clipping the inactive pane and disabling touches. Use
the default when hidden controls must be removed from accessibility traversal.
