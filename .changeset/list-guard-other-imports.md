---
"@flyck/ui": patch
---

The `@flyck/list` build check no longer fails apps that import other `@flyck/ui` components. It looked at whether any of the List module's code stayed in the bundle, and its top-level setup always does; it now fails only when `List` or `SectionList` itself is kept.
