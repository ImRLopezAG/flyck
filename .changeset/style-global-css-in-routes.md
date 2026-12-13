---
"@flyck/style": minor
---

The Tailwind stylesheet of `@flyck/style/plugin/tailwind` now defaults to `global.css` in flyck's routes folder (`src/routes/global.css`, or `src/app/global.css` with `routesDirectory: "app"`), beside the routes it styles. An app whose stylesheet is still at `src/global.css` keeps working: the plugin falls back to it when the routes folder has none. An explicit `css` option is unchanged.
