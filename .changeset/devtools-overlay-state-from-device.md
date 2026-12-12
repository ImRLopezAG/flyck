---
"@flyck/devtools": patch
---

The app reports whether the URL overlay is shown in its snapshot, and the panel's overlay button reads that state instead of keeping its own: it says "Show URL overlay" or "Hide URL overlay" and sends the opposite of what the device reports. After a relaunch the first press now shows the overlay instead of doing nothing.
