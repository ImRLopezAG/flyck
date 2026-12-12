---
"@flyck/ui": patch
"@flyck/list": patch
---

The `List`'s debug warning about slow row binds is accurate now. It uses the display's frame budget at its current refresh rate (16.7 ms at 60 Hz, read from the native list), not a fixed 120 Hz one. It ignores binds that created a row's native views, the first of each row type included. It warns only when 5 of a type's last 20 binds ran over budget, and the message says exactly that. A new `onBind` prop reports each bind's duration and whether it created native views, for profiling in release builds.
