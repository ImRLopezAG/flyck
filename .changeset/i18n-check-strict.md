---
"@flyck/i18n": patch
---

`flyck i18n check --strict` fails when a target catalog has an empty or fuzzy entry, and lists the untranslated ids per locale. Plain `check` and the production build still accept untranslated entries, so apps mid-translation keep building.
