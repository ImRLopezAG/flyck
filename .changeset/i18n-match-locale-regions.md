---
"@flyck/i18n": patch
---

`matchLocale` drops subtags one by one and then accepts any shipped locale of the same language, so pt-PT picks pt-BR, en-GB picks en-US and zh-Hant-TW picks zh-Hant instead of falling back to the source locale.
