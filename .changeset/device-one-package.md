---
"@flyck/device": minor
---

The device packages are one package, `@flyck/device`, with an entry per API: `@flyck/device/audio`, `@flyck/device/audio/ui`, `@flyck/device/clipboard`, `@flyck/device/haptics`, `@flyck/device/image-picker` and `@flyck/device/review`. Each API stays a separate native module, linked only when the app lists it in app.json `modules` (for example `"node_modules/@flyck/device/audio"`). The `@flyck/device/plugin` bundler plugin fails the build when the app imports an API it does not link. `@flyck/device-audio`, `-clipboard`, `-haptics`, `-image-picker` and `-review` are gone.
