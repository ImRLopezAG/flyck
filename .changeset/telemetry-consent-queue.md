---
"@flyck/telemetry": patch
---

Telemetry no longer collects events without consent, clears the stored queue when consent is revoked, and keeps the queue bounded, prunes removed adapters and recovers from corrupt storage.
