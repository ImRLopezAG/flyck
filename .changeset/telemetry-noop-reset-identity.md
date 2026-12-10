---
"@flyck/telemetry": patch
---

The no-op telemetry module (used when the root declares no telemetry) now includes `resetIdentity`, so sign-out no longer throws.
