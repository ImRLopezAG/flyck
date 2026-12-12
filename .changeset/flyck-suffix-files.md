---
"flyck": minor
---

Files ending in `.widget.tsx` and `.task.ts` under the routes folder are no longer routes. The route scan and route scaffolding skip them, and `flyck/plugin` exports helpers that packages use to collect them by id (`scanSuffixFiles`), scaffold empty ones (`scaffoldSuffixFile`) and check that each stands alone (`suffixFilesPlugin`). A route file that used one of these names, such as `foo.task.ts` for `/foo/task`, needs a new name.
