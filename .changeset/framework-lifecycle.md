---
"flyck": patch
"@flyck/image": patch
"@flyck/flags": patch
"@flyck/telemetry": patch
---

Stop queued links and restoration when a window disconnects. Resume sockets on window promotion and respect offline backoff. Avoid duplicate image requests and allow feature flags to refresh after a synchronous provider failure. Discard pending telemetry and route context on consent revocation.
