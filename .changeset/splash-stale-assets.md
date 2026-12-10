---
"flyck": patch
---

`flyck splash` and `flyck setup` now record the splash assets they write in `.flyck/generated-splash.json` and remove the ones no longer generated, so changing `splash.image` from `.png` to `.jpg` no longer leaves a duplicate Android drawable or a stale file in the iOS imageset.
