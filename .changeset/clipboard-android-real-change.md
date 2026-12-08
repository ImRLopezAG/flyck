---
"@flyck/device-clipboard": patch
---

On Android `onChange` no longer fires every time the window regains focus; it fires when the clip's timestamp shows a new copy. The clipboard and focus listeners are also released when the object is disposed.
