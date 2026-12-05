# Kitchen Sink

A small notes app that shows nitro-router's navigation and native UI on iOS and Android.

## Run it

From the repository root:

```sh
bun install
bun run build                 # native bundles read nitro-router from apps/router/dist
cd packages/examples/kitchen-sink
bun run ios -- --device <simulator UDID>
bun run android -- --device <emulator serial>
```

Sign in with any name. A cold start is always signed out.

Deep links use the `kitchensink` scheme, for example:

```sh
xcrun simctl openurl booted "kitchensink://notes/42"
adb shell am start -a android.intent.action.VIEW -d "kitchensink://notes/42"
```

Harness tests: `bunx nitro-ui test --platform ios --device <id>` (or `--platform android`).

## What it shows

| Feature                                                                        | Where                                                        |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| Tabs, each with its own stack                                                  | `src/routes/_authed/_tabs.tsx`                               |
| Loader-backed screens with TanStack Query, preloading and a pending screen     | `notes/index.tsx`, `notes/$id.tsx` (note 7 is slow)          |
| A route's not-found screen                                                     | Notes → "A missing note"                                     |
| A modal with header buttons that guards an unsaved draft                       | `notes/new.tsx`                                              |
| A sheet with detents and a grabber                                             | Explore → Sheet with detents                                 |
| Header search bound to the URL, with scopes                                    | Explore → Header search                                      |
| A large title on iOS that collapses as the list scrolls (no effect on Android) | Notes                                                        |
| Native header bar items, menus and a bottom toolbar                            | Explore → Header and toolbar items                           |
| A slot with its own routes and stack (the mini player)                         | `src/routes/@player/`                                        |
| A platform-specific route, not found on Android                                | `src/routes/ios-only.ios.tsx`                                |
| A protected area with middleware, sign-in redirect and sign-out reset          | `src/routes/_authed.tsx`, `src/auth.ts`, Settings → Sign out |
| Deep links that wait for sign-in                                               | `kitchensink://notes/42` while signed out                    |
| Theme: system colours, tokens, a persisted light/dark choice                   | `src/theme.ts`, Settings → Appearance                        |
| Shared native controls                                                         | Explore → Controls                                           |
| Alerts, action sheets and a bottom sheet                                       | Explore → Dialogs                                            |
| Toasts, including on navigation                                                | Explore → Toasts                                             |
| Splash screen and devtools                                                     | `app.json` plugin options                                    |
