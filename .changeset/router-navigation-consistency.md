---
"flyck": patch
---

Navigation now agrees with the route the router resolves.

- Back and `go(-n)` resolve blocker destinations across the root and tab stacks. This includes multi-step back from a modal over the tabs, even when there are fewer screens to pop than requested.
- A back or `go(-n)` lands only where the blockers approved. When a tab selection or a native pop changes its destination, or the screen it leaves, before it runs, the blockers are asked again about the new one. With nowhere left to go, or when it comes back to a change its blockers were already asked about, it is dropped, so a blocker that switches tabs cannot hold up later navigation.
- `proceed()` from `usePreventRemove` or `onBeforeRemove` removes only the screen the attempt was made on. While another tab is selected or a modal covers the screen, it does nothing instead of popping what is shown.
- An href in another letter case, such as `/FEED/2` or `myapp://Feed/7`, goes to the outlet and presentation its route declares, following `caseSensitive` on the router and on each route as the router matches it. Cold-starting at a case-insensitive tab root such as `/FEED` creates one entry for the root, and so does returning to that root later by a push, a redirect or a launch URL. Search and hash still distinguish entries.
- Returning to a screen in a stack reuses its history entry when only case-insensitive route text changes. Route parameter values keep their case.
- Outlets parse history URLs with the app router's options before selecting tabs or comparing entries. This covers basepaths, percent-encoded paths, overlapping optional segments, parameter prefixes and suffixes, and splats.
- `openUrl` and `resolveIncomingUrl` refuse a deep link or app path whose dot segments collapse to a protocol-relative path, such as `myapp://.//evil.com/x`.
- On an index route, picking a header search scope while typed text is waiting for its debounce keeps both the text and the scope.
- A screen the router popped keeps its options, such as a sheet's detents and dismissal, until native removes it, however many outlet updates come first.
