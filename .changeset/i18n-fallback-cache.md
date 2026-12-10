---
"@flyck/i18n": patch
---

Untranslated messages reuse one source-locale formatter per message and cache their ids instead of building a translator and hashing the message on every call, and a missing translation warns once in development instead of on every render.
