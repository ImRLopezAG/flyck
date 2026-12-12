---
"@flyck/telemetry": minor
---

`screen_view` is now recorded when a screen gains focus and names the screen being entered; before, it was recorded when the screen was left, one navigation late. Time on screen moves to an `event` named `screen_leave`, recorded when the screen loses focus, with the same route id, the screen's name in `screen` and `durationMs`. Adapters that forward events, such as PostHog, now also send `screen_leave`.
