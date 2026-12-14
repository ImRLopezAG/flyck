---
title: Mobile playback, scanning and hardware verification
type: feat
status: active
---

## Scope and decisions

Start from 69074168 for integration #98. Keep playback opt-in and existing camera, barcode and video calls compatible. Use system media and document interfaces and on-device recognition. Hardware evidence must come from live native APIs and operator observations. No physical results are assumed.

## Implementation and acceptance

1. Extend device/audio and video with iOS and Android background playback, system controls and PiP lifecycle handling. Wire native host configuration, release sessions on teardown and report unsupported states. Verify opt-in behavior, commands and cleanup with scoped tests and review.
2. Extend camera on both platforms with document capture and still-image OCR. Define return values, permission, cancellation, unavailable and concurrent-operation outcomes. Test the public contract and regenerate changed Nitro bindings in each module.
3. Trace Bluetooth, NFC and map support through configuration and native code. Provide repeatable physical checks with explicit outcomes, cleanup, privacy-safe evidence and setup instructions. Verify evidence logic separately from hardware.
4. Review bindings against implementations, run scoped package tests and type checks, document limitations and add a changeset. Leave native builds, physical runs and CI to integration.
