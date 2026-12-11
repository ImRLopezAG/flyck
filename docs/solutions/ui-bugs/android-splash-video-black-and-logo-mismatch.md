---
title: Android splash intro video shows black and cannot fade; overlay logo does not match the system splash
date: 2026-12-04
category: ui-bugs
module: packages/splash (HybridSplashVideo) and the flyck splash overlay
problem_type: ui_bug
component: frontend
symptoms:
  - "On Android the splash overlay shows a black rectangle where the intro video should be, and the fade-out leaves it on screen"
  - "The overlay logo jumps in size after the Android 12+ system splash hands over"
  - "Splash timing looks broken with white frames on Debug cold starts"
root_cause: wrong_api
resolution_type: code_fix
severity: medium
tags: [android, splash, textureview, surfaceview, videoview, nitro-renderer, release-build]
---

# Android splash intro video shows black and cannot fade

## Problem

The Android splash intro played its video in a `VideoView`. The overlay drew it as black and could not fade it out. The overlay logo also did not line up with the icon the Android 12+ system splash had just drawn.

## Symptoms

- A black hole where the video should be, which stays visible while the rest of the overlay fades.
- The logo changes size at the hand-off from the system splash to the overlay (the overlay drew it at 160 dp).
- On Debug builds the cold start shows white frames between the system splash and the overlay.

## What Didn't Work

- **Keeping `VideoView`.** It is a `SurfaceView`, which renders on its own window surface outside the view hierarchy. Parent alpha, view transforms and overlay compositing do not apply to it.
- **Returning a bare `TextureView` as the Nitro view.** Nitro's `ViewState` sets a background drawable on the view it manages, and `TextureView` does not support a background (on API 24+ setting one throws UnsupportedOperationException). The first attempt blanked the whole Release app.
- **Judging splash timing on a Debug build.** Debug cold starts fetch the bundle from the dev server while the splash runs, which produces white frames that Release never shows.

## Solution

`packages/splash/android/src/main/java/com/margelo/nitro/flyck_splash/HybridSplashVideo.kt`:

- Play through `MediaPlayer` into a `Surface` built from a `TextureView`'s `SurfaceTexture` (`TextureView.SurfaceTextureListener`). A `TextureView` is an ordinary view, so it fades with the overlay.
- Wrap the `TextureView` in a plain `FrameLayout` and give that container to `ViewState`, so the background lands on the container (see the comment "ViewState sets a background, which a TextureView refuses" in that file).
- Apply the resize mode with a `Matrix` on the texture, since `TextureView` does not letterbox or crop by itself.

`packages/flyck/src/splash/SplashOverlay.tsx` (`LaunchLogo`): on Android, draw the image at 288 dp inside a 192 dp container clipped to a circle (corner radius 96). iOS keeps 160 pt.

## Why This Works

Only views inside the hierarchy take part in alpha animation and compositing, so the video has to render into a `TextureView`, not a `SurfaceView`. The Android 12+ `SplashScreen` API draws the icon at 288 dp and masks it to a 192 dp circle, so an overlay matching those numbers takes over with no visible jump.

## Prevention

- Do not use `VideoView`/`SurfaceView` for anything that must fade, animate or sit under other views. Use `TextureView` with `MediaPlayer` (or a player that renders into a `Surface`).
- Any Nitro native view whose Android view refuses a background (`TextureView`, and others that override `setBackground`) must be wrapped in a container that `ViewState` manages.
- Check splash timing and hand-off on a Release build, on both a cold start and a warm start.
- When matching a system splash, take the sizes from the platform spec (288 dp icon, 192 dp mask), not from the iOS layout.
