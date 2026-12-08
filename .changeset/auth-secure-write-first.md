---
"@flyck/auth": patch
---

`secureStore.set` writes the new value before deleting the copy under the other protection, so a crash mid-write never loses the stored value (such as a rotated refresh token). The native module gains `secureDeleteCopy(key, protectedCopy)`.
