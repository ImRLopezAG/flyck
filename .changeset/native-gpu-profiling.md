---
"flyck": patch
"@flyck/telemetry": patch
"@flyck/devtools": patch
---

The development performance stream reports native GPU time separately from display callback intervals. On Android 12 and later this is each frame's GPU time from FrameMetrics. On iOS devices it is the GPU time charged to the app process. Presentation time is always reported as unavailable, because the probes do not own the rendered surfaces. GPU time that can't be measured is reported as unavailable with a reason: `platformUnsupported`, `osTooOld`, or a missing native module.
