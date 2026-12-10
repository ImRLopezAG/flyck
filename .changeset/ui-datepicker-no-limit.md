---
"@flyck/ui": patch
---

`DatePicker` passes no limit as undefined instead of NaN, so an unchanged picker no longer re-sends its limits on every render.
