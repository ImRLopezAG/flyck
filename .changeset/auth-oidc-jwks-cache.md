---
"@flyck/auth": patch
---

The OIDC adapter caches the provider's signing keys (refetching for an unknown key id) instead of fetching the JWKS on every ID-token check, and accepts token responses whose `expires_in` is missing or a numeric string.
