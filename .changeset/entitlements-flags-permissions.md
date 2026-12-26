---
"@flyck/purchases": patch
"@flyck/flags": patch
"@flyck/permissions": patch
---

Revoked or expired store purchases lose access even when backend verification fails or has not answered yet. Flags and variants with prototype-property names behave like other names, and late permission checks no longer overwrite a request's answer.

Pending replacements preserve only the entitlements their configured, non-consumable products cover. Confirmed purchases update access independently, and a later store refresh can apply revocations or expiry while earlier verification is still pending.

Google Play purchase tokens finish once all their consumable products have been delivered. Products on a shared receipt receive separate verification verdicts.
