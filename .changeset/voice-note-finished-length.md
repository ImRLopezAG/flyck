---
"@flyck/device": patch
"flyck": patch
---

A voice note that played to the end shows its full length again, rounded to the nearest second like the stored length (a 3.95 s note reads 0:04, not 0:03), with the knob back at the start. `formatDuration(ms, "round")` formats a length, and `voiceNoteProgress(player)` gives what a custom bubble shows. The voice UI's buttons carry their labels and the button role on the tap target instead of the glyph inside it, so screen readers and test tools find them as buttons; `AccessibleView` is exported from `flyck/kit` for packages, and on Android a view `AccessibleView` marks as a button is reported as clickable.
