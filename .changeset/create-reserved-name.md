---
"create-flyck": patch
---

A name whose URL scheme is reserved (`data`, `file`, `about`, …) or whose default bundle id segment is a Kotlin/Java keyword (`new`) is now rejected up front with an error about the name.
