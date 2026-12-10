---
"@flyck/auth": patch
---

A silent token refresh no longer notifies `subscribe` listeners, so the router stops re-running every loader on each refresh; only a change of status or user does.
