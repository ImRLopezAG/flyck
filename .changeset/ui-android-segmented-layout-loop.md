---
"@flyck/ui": patch
---

On Android, `SegmentedControl` and `SplitButtonLayout` no longer lay out again on every frame once they are on screen. Their Material button group was measured again after each layout, and a button group's measure resets its buttons' layout params, which requested another layout (Android 13 logged "requestLayout() improperly called by MaterialButtonToggleGroup … during second layout pass" about 30 times a second).
