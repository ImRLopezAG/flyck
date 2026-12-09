---
"@flyck/i18n": patch
---

A plain `{n}` in the English message now only accepts a plain, number, plural, selectordinal or select argument in a translation; `{n, date}` or `{n, time}` is reported as `argument-role`.
