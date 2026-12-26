---
"@flyck/purchases": patch
"@flyck/flags": patch
"@flyck/permissions": patch
---

Revoked or expired store purchases lose access even when backend verification fails or has not answered yet. Flags and variants with prototype-property names behave like other names, and late permission checks no longer overwrite a request's answer.
