---
"@flyck/i18n": patch
---

A production build fails on extraction diagnostics, such as a reassigned translator, as `flyck i18n check` already did, instead of only warning and shipping untranslated calls.
