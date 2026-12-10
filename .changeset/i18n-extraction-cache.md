---
"@flyck/i18n": patch
---

Development extraction is faster: each source file's extraction is cached by a hash of its contents, unchanged catalogs are recognised by their bytes before any parsing, and the locale modules share one parsed source catalog until its file changes.
