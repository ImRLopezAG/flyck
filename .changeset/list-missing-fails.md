---
"@flyck/ui": minor
---

A build whose bundle renders `List` or `SectionList` now fails when the app lacks `@flyck/list`, with the fix (`bunx flyck add list`). In development, a native build without it throws instead of warning, so a list can no longer quietly fall back to Nitro UI's view.
