---
"flyck": patch
---

Navigation now agrees with the route the router resolves.

- Back and `go(-n)` resolve blocker destinations across the root and tab stacks. This includes multi-step back from a modal over the tabs, even when there are fewer screens to pop than requested.
- An href in another letter case, such as `/FEED/2` or `myapp://Feed/7`, goes to the outlet and presentation its route declares, following `caseSensitive` on the router and on each route as the router matches it. Cold-starting at a case-insensitive tab root such as `/FEED` creates one entry for the root. Search and hash still distinguish entries.
- `openUrl` and `resolveIncomingUrl` refuse a deep link or app path whose dot segments collapse to a protocol-relative path, such as `myapp://.//evil.com/x`.
- On an index route, picking a header search scope while typed text is waiting for its debounce keeps both the text and the scope.
- A screen the router popped keeps its options, such as a sheet's detents and dismissal, until native removes it, however many outlet updates come first.
