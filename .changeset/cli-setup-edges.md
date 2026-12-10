---
"flyck": patch
"create-flyck": patch
---

Fixed `flyck setup`, `flyck add`, the route plugin and the starter in several cases. Setup no longer writes a second `android:theme` to MainActivity, handles CRLF manifests, keeps numeric character references in Info.plist, and works on apps with only an iOS or only an Android project. A failed `flyck add` restores package.json. New helper, stylesheet and slot files in the routes folder are no longer given a route template, and only route files trigger regeneration. Route imports and package-manager commands work on Windows.
