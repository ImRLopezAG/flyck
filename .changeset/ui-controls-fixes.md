---
"@flyck/ui": patch
---

Controls pick their `ios` or `android` options by the running platform, so options passed through a wrapper no longer leak across platforms. TextField, SegmentedControl and Pager return to their controlled value when the app rejects a change. Pull-to-refresh no longer spins forever when `refreshing` stays false, and keeps the ScrollView's layout. SwipeActions and ContextMenu pass the app's ref through, LoadingIndicator shows Material's loading indicator on Android, and controls keep their callbacks stable across renders.
