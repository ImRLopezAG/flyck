---
"@flyck/style": patch
---

`color-mix()` with two 0% weights, or a weight below 0% or above 100%, is now invalid as CSS Color 5 says, so the colour is not applied instead of resolving to transparent or an extrapolated colour.
