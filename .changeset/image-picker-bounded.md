---
"@flyck/device-image-picker": patch
---

On iOS, picked items load a few at a time, and images picked with `quality` below 1 are re-encoded with ImageIO instead of a full UIImage round trip.
