---
"@flyck/tasks": minor
---

Tasks can live beside the feature that owns them, as `*.task.ts` files anywhere under the routes folder, with the id taken from the file name. `src/tasks/` keeps working, and ids must be unique across both places. While the dev server runs, an empty `*.task.ts` is filled with a `defineTask` template, and the build fails when a task file imports a route or the router.
