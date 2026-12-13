---
"@flyck/ui": patch
---

`Badge` (with `Badged`, alias `BadgedBox`), `Card` (alias `GroupBox`), `Chip` and `Overlay` now import from `@flyck/ui` and render on both platforms. On iOS a badge is a red capsule, a card is a GroupBox (a titled container inset by 16) and a chip is a small bordered button; Android keeps the Material badge, card and chip. Android-only details such as a card's `variant` or a chip's `radius` go under `android={{ ... }}`. `@flyck/ui/android` still exports `Badge`, `BadgedBox`, `Card` and `Chip` with their old props, and `@flyck/ui/ios` still exports `Overlay`.
