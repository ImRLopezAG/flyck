---
"@flyck/i18n": patch
---

Untranslated and fuzzy messages in a locale's catalog are shipped apart from its translations and formatted with the source locale's plural rules ("21 items", not "21 item" in Russian), and flyck's built-in translations now win over that English fallback.
