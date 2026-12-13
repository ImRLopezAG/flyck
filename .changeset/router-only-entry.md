---
"flyck": minor
"create-flyck": minor
---

`src/router.ts` is the app's only entry file. An app no longer needs a `src/index.tsx` that imports `flyck/entry`, nor an `entry` in app.json: when Nitro UI's entry is missing, or when app.json's `entry` names the router file, `flyck/plugin` serves the bundle entry itself, which runs `flyck/entry` and loads `getRouter` through `virtual:flyck/router-entry`. It works in the dev server and in release builds (`nitro-ui bundle`, `flyck release`, `flyck updates publish`).

- `routerEntry` now defaults to `router.ts`, or `router.tsx` when only that exists.
- An existing `src/index.tsx`, or a custom app.json `entry`, keeps bundling unchanged. `flyck doctor` warns when an `index.tsx` only imports `flyck/entry` and can be deleted, and fails when the router file is missing.
- The `create-flyck` starter ships `src/router.ts` and no `src/index.tsx`.
