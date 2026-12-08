---
"flyck": patch
---

Fixed two bugs found in review. A route opened twice in one stack no longer loses its bar button handlers when the upper copy closes. A navigation container now creates its reconciler outside render, so it keeps working under StrictMode, and a slot no longer replaces its reconciler on every render.
