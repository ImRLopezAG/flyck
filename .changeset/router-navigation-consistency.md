---
"flyck": patch
---

Navigation now agrees with the route the router resolves.

- A navigation blocker is told where a back or `go(-n)` really lands: the screen beneath the tabs when backing out of a tab's root, or the focused tab's top screen when closing a modal over the tabs. A guard that only allows certain destinations can no longer be bypassed this way.
- An href in another letter case, such as `/FEED/2` or `myapp://Feed/7`, goes to the outlet and presentation its route declares, following `caseSensitive` on the router and on each route as the router matches it.
- `openUrl` and `resolveIncomingUrl` refuse a deep link or app path whose dot segments collapse to a protocol-relative path, such as `myapp://.//evil.com/x`.
- On an index route, picking a header search scope while typed text is waiting for its debounce keeps both the text and the scope.
- A screen the router popped keeps its options, such as a sheet's detents and dismissal, until native removes it, however many outlet updates come first.
