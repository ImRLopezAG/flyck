---
"@flyck/device-image-picker": patch
---

On Android a pick whose activity is destroyed while the picker is open now resolves with no items instead of hanging and leaving every later `pick` refused as already open.
