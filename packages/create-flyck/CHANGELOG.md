# create-flyck

## 0.0.1-alpha.1

### Patch Changes

- 421ac2d: Build tooling resolves modules the way TypeScript and Node do, and devtools and i18n keep what they promise.

  - tsconfig `paths` from a base config shared by two `extends` parents now apply through the later parent, as TypeScript reads them.
  - Development builds compile linked workspace packages from `src` for root shorthand and conditional exports, including array targets. Arrays and conditions follow Node's fallback order, and an `exports` field Node rejects as invalid is left to the bundler.
  - The `linking` option treats schemes and domains that differ only in case as one entry, keeping the first spelling.
  - App setup instructions consistently format `cd` commands on Windows and POSIX. They quote paths with spaces and handle names beginning with `-` on POSIX. On Windows, a folder name containing `%`, `!`, `$`, a backtick, square brackets or curly double quotes gets a plain instruction to open the folder instead of a command.
  - The devtools network panel hides URLs nested in the path, including plain `/proxy/https://…`, encoded `/proxy/https%3A%2F%2F…` and protocol-relative `/proxy///example.com/…`, and refuses to mock or replay them. Ordinary drive paths such as `/proxy/C:/report.pdf` stay eligible. The panel also withholds `mailto:`, `tel:`, `sms:`, `data:` and `javascript:` URIs in the path and private path names encoded more than once.
  - i18n extraction picks up route option functions written with quoted keys, such as `'screenOptions': ({ t }) => …`, and quoted `headerSearch` and `placeholder` keys.

- 9a5f0bc: Fixed `flyck setup`, `flyck add`, the route plugin and the starter in several cases. Setup no longer writes a second `android:theme` to MainActivity, handles CRLF manifests, keeps numeric character references in Info.plist, and works on apps with only an iOS or only an Android project. A failed `flyck add` restores package.json. New helper, stylesheet and slot files in the routes folder are no longer given a route template, and only route files trigger regeneration. Route imports and package-manager commands work on Windows.
- 73ddd04: A name whose URL scheme is reserved (`data`, `file`, `about`, …) or whose default bundle id segment is a Kotlin/Java keyword (`new`) is now rejected up front with an error about the name.
- f7b26e1: When install or `flyck setup` fails, the starter keeps the created folder and prints the exact commands to resume instead of leaving a rerun stuck at "is not empty".
- c30a58f: Every app now needs a `public/` folder at its root, and the asset paths in `app.json` (the `icon` and `splash` options and `@flyck/notifications`' `icon`) are relative to it. The build fails without the folder and watches it in development; `flyck setup` and `create-flyck` create it and `flyck doctor` checks it. Paths that leave `public/` are rejected.

  Breaking: move your icon, splash and notification images into `public/` and drop the old prefix, so `"./assets/icon/icon.png"` becomes `"icon/icon.png"` for `public/icon/icon.png`. Old-style values (`./…`, `public/…`, absolute paths, or a file still at its old place) fail with the value to write instead.

- c3d7879: `src/router.ts` is the app's only entry file. An app no longer needs a `src/index.tsx` that imports `flyck/entry`, nor an `entry` in app.json: when Nitro UI's entry is missing, or when app.json's `entry` names the router file, `flyck/plugin` serves the bundle entry itself, which runs `flyck/entry` and loads `getRouter` through `virtual:flyck/router-entry`. It works in the dev server and in release builds (`nitro-ui bundle`, `flyck release`, `flyck updates publish`).

  - `routerEntry` now defaults to `router.ts`, or `router.tsx` when only that exists.
  - An existing `src/index.tsx`, or a custom app.json `entry`, keeps bundling unchanged. `flyck doctor` warns when an `index.tsx` only imports `flyck/entry` and can be deleted, and fails when the router file is missing.
  - The `create-flyck` starter ships `src/router.ts` and no `src/index.tsx`.

## 0.0.1-alpha.0
