---
"@flyck/ui": patch
---

`Carousel` now imports from `@flyck/ui` and renders on both platforms: a SwiftUI ScrollView of coloured tiles that snaps to them on iOS (iOS 17 and later; it scrolls freely on iOS 16), and Material's carousel on Android. An item's `icon` takes an SF Symbol on iOS and a drawable on Android, or one per platform. Material's `strategy` goes under `android={{ ... }}`. `@flyck/ui/android` still exports `Carousel` with `strategy` at the top level.
