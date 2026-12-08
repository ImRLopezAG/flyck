---
"@flyck/purchases": patch
---

On Android the 30-second ownership requery now pauses while the app is in the background and refreshes once when it returns to the foreground, instead of querying Play Billing for the whole process lifetime.
