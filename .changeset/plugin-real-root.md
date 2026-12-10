---
"flyck": patch
---

The flyck plugin resolves the app root's real path once and passes it to every part, so a symlinked app root no longer makes the route tree generator and the platform plugin disagree about which tree to bundle; the build registry keys entries by the real path too.
