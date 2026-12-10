---
"flyck": patch
"@flyck/ui": patch
---

Each toast now records the router it was raised from. The new `useToast()` hook ties toasts to the calling component's router (`toast` keeps using the latest one), a tap navigates that toast's router instead of the newest window, and `ToastStack` takes a `router` prop to show only one window's toasts.
