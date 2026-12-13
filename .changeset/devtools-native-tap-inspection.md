---
"@flyck/devtools": patch
"@flyck/style": patch
"flyck": patch
---

The Styles panel can pick an element on the device. "Pick on device" makes the app wait for one tap, which the app does not receive; the panel then selects the innermost styled view under it and shows that view's window frame, native class, visibility and accessibility (element, role, a label and hint cut to 80 characters, nothing for secure text entry), plus the frontmost native view when it is not the styled one. Picking is opt-in and one-shot: nothing native is loaded or captured until the first pick, and cancelling, a reload or closing the connection removes the capture. flyck adds the development-only `ViewInspector` native module on iOS and Android, and `@flyck/style` reports each styled view's native view to inspectors so a tap can be matched to it. Apps need a native rebuild to pick; without it the panel says so.
