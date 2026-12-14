---
title: Optional native Lottie playback
type: feat
date: 2026-12-14
---

# Optional native Lottie playback

Ship a separate @flyck/lottie package for bundled, self-contained JSON. The user requires native iOS and Android playback and no dependency from Flyck. Follow packages/video, with a Flyck peer for the same live accessibility state as flyck/motion. nitro-ui-lottie 0.1.1 typechecks with renderer 0.6 but excludes it in its peer range. Use official Airbnb libraries directly to avoid an unsupported install.

1. Register the workspace, peer versions, native manifests, generated Nitro bindings and public type smoke test. Check lockstep and codegen.
2. Load each source into a fresh view. Drive playback natively, suspend offscreen, invalidate interrupted runs, and release on disposal. Surface decode failure. Verify signatures against generated specs and parse Swift.
3. Add a typed component and ref with normalized seeks, looping, cancellation, completion and a static frame under reduced motion. Test the wrapper against fake hosts including stale events, source changes, unmount and malformed input. Include a usable asset, docs and changeset.
4. Run scoped tests, types and formatting. Native builds and device verification are deferred until main by request. Verify backgrounding, looping and real asset playback on both platforms then.
