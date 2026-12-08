---
"flyck": patch
---

iOS and Android builds now keep their route mirror and slot trees in separate cache folders (`node_modules/.cache/flyck/<platform>`), and generated files are written atomically, so bundling both platforms at once no longer races.
