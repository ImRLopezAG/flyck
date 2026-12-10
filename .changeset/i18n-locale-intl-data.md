---
"@flyck/i18n": patch
---

Plural-rules and relative-time data for each locale now loads with that locale's catalog chunk instead of at startup. The polyfills and the source locale's data stay eager.
