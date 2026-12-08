---
"@flyck/device-image-picker": patch
---

On Android a pick with `quality` below 1 now subsamples large photos while decoding (longer side at most 4096 px) instead of decoding them at full resolution, which could run out of memory.
