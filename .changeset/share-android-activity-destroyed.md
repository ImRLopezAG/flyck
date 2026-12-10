---
"@flyck/share": patch
---

On Android a share whose activity is destroyed while the chooser is open (for example on recreation) now resolves as not completed instead of never settling.
