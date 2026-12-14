---
"flyck": patch
---

Editing a route file in the dev server no longer reloads the app at its first screen. `flyck/plugin` makes each route file that only exports `Route` accept its own updates. Compatible edits now apply to the live route tree, so stacks, tabs and slots stay where they were and React Refresh keeps screen state. Components and pending, error and not-found screens update in place. Data options such as `loader` and `beforeLoad` load the route's mounted matches again. Structural edits still do a full reload and log the reason, as do unknown values, path changes and files with extra exports. Release bundles contain none of it.
