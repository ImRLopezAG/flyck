---
"@flyck/list": patch
"@flyck/ui": patch
"@flyck/devtools": patch
---

Reuse unchanged iOS cell bindings, avoid unnecessary size scans in lists and combine bursts of inspector snapshots while preserving individual events.

Lists without scroll consumers skip native scroll event delivery. Lists that track visible items reuse the last range while the data and visible indices stay the same. Percentage thresholds still update on every scroll.
