---
"flyck": minor
"create-flyck": minor
---

Every app now needs a `public/` folder at its root, and the asset paths in `app.json` (the `icon` and `splash` options and `@flyck/notifications`' `icon`) are relative to it. The build fails without the folder and watches it in development; `flyck setup` and `create-flyck` create it and `flyck doctor` checks it. Paths that leave `public/` are rejected.

Breaking: move your icon, splash and notification images into `public/` and drop the old prefix, so `"./assets/icon/icon.png"` becomes `"icon/icon.png"` for `public/icon/icon.png`. Old-style values (`./…`, `public/…`, absolute paths, or a file still at its old place) fail with the value to write instead.
