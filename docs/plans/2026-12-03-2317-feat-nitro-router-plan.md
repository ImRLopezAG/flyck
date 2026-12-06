---
title: nitro-router - Plan
type: feat
date: 2026-12-03
topic: nitro-router
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
deepened: 2026-12-04
---

# nitro-router - Plan

## Goal Capsule

- **Objective:** A Nitro UI developer adds files under `src/routes/` and gets a native iOS and Android app with stacks, tabs, split views and parallel slots, typed links and params, route data loading, auth guards and deep links, written with TanStack Router's `createFileRoute` API and configured entirely from `app.json` plugin options, `src/router.tsx` and the root route `src/routes/__root.tsx`.
- **Means:** `@tanstack/router-core` resolves what to show; nitro-ui-navigation's native navigators show it, kept in step by a slot-aware navigation history and a reconciler (KTD1, KTD2). A nitro-router bundler plugin generates the route tree (KTD5).
- **Release:** alpha. Pre-1.0 Nitro UI is pinned exactly (KTD9).
- **Product authority:** this plan. Decisions marked `session-settled:` in Key Decisions and Key Technical Decisions are final.
- **Stop conditions:**
  - U3's exit criteria fail on the iOS simulator. Stop and report before starting U4 or any later unit.
  - U3's unpatched run showed ungated default behaviour failing on stock Nitro UI 0.3.0, and the failures were reported on 2026-12-04. The user's gating or documentation decision is recorded under Deferred / Open Questions and must be settled before U16 and U17 ship the example and docs.
  - Research or execution shows a `session-settled:` decision cannot work. Stop and report; do not work around it.
  - Any action that publishes outside this repo, such as opening the upstream PRs in U18. Ask first.
  - Committing. Commit only when the user asks. On 2026-12-04 the user granted one local commit per unit for the `lfg` runs on `feat/nitro-router-alpha`.
- **Execution profile:** nitro-router lands as one branch and one PR in this repo, opened only when the user asks. The #932 and #933 fixes also go to margelo/nitro-ui as two separate upstream PRs (U18). That repo is separate, so this is not a split of this PR.
- **Who finishes:** `ce-work` executes the units in order. The user approves commits and the upstream PRs.
- **Open blockers:** none for planning. Released upstream fixes for #932 and #933 gate making R21, R35 and R39 the default (KTD10).

---

## Product Contract

Product Contract preservation: changed R2, R13, R32, R37, R38, R40 and R42, and added R46–R256, to record the user-directed decisions on configuration, entry files, the `__root` app root, platform variants, parallel routes, the splash, nitro-router's native module and CLI, typed env variables, the platform integration surfaces, devtools, native UI components, i18n, theming, notifications, toasts, telemetry, background tasks, offline behaviour, the database layer, the example apps, authentication, biometric unlock, deep-linking additions, styling, permissions, purchases, flags, secure screens, sheet detents, search indexing, header search, sharing, forms, accessibility and device helpers. Also added the #955, missing-native-event and Nitro UI native-integration dependencies, and changed the release wording to alpha. Other requirements are unchanged.

### Summary

`nitro-router` is a mobile-only router package for Nitro UI, released as an alpha. Route files use TanStack Router's `createFileRoute`, extended through module augmentation with native navigator, screen option, native event, middleware and slot options. Apps configure it through plugin options in `app.json`, a Start-style `src/router.tsx`, and a `__root.tsx` root route that is the app's root layout. nitro-router ships its own native module and a small CLI that writes the native settings it owns: deep-link entries and the splash screen. It ships in a Bun + Turborepo monorepo with a docs site and example apps.

The plan proves the riskiest part first. A custom history is kept in step with native stacks and tabs, and checked on the iOS simulator against a locally patched nitro-ui-navigation. Everything else is built on that proven core, in the brainstorm's order.

### Problem Frame

Nitro UI renders UIKit and Android views directly from React and builds with Vite 8 and Rolldown, but its navigation is a React Navigation-style tree written by hand. There is no file-based routing, no typed paths, no route-level data loading, and no deep-link mapping. Nitro UI's `Linking` module can only open outgoing URLs, so an app cannot even read the URL it was launched with.

Expo Router solves file-based routing for React Native, but it is tied to Metro and React Native and is weaker than TanStack Router at path and search typing, loader caching, and guards. TanStack Router has those features, but its React adapter renders DOM elements and assumes a single linear browser history. Native apps have a tree of stacks, per-tab history, modals, side-by-side panes, and the OS popping screens on its own.

### Key Decisions

- **TanStack decides what to show; native navigators decide how.** Router-core owns matching, params, search, loaders and guards. React Navigation routers inside nitro-ui-navigation own native stack and tab state, so swipe-back and per-tab stacks stay correct. Governs R1, R9, R10. (session-settled: user-approved — chosen over an Expo Router-style generated React Navigation tree: that loses loaders, search validation and typed links)
- **Mobile only.** No web target, SSR, head management or browser history. Governs R44. (session-settled: user-directed — chosen over supporting web as well: the product's value is native-specific behaviour)
- **Extend `createFileRoute` through `declare module '@tanstack/router-core'` augmentation, as TanStack Start does.** Plain options go on `UpdatableRouteOptionsExtensions`; options that need params or loader data go on the generic `FilebaseRouteOptionsInterface`. Governs R5, R6, R12. (session-settled: user-directed — chosen over a separate config API: keeps TanStack's route shape)
- **Build on `@tanstack/router-core` only, not `@tanstack/react-router`.** Its `Link` renders `<a>`, it peers on `react-dom`, and both packages augment the same interfaces, so loading both would conflict. Governs R4.
- **Static `screen` options on the route plus a `Route.useScreenOptions` hook.** `useRouteContext` keeps its TanStack meaning (reading context). Governs R12, R13, R14. (session-settled: user-approved — chosen over overloading `useRouteContext` to write options: that hook already means "read route context")
- **Options are typed per navigator from a generated route → navigator map.** Governs R15. (session-settled: user-approved — chosen over a union type with dev-time warnings)
- **Dynamic options apply in a layout effect.** Governs R14. (session-settled: user-approved — chosen over after-paint updates: avoids header flicker; Nitro UI renders synchronously)
- **Option names follow React Navigation.** Governs R16. (session-settled: user-approved — chosen over new names: familiar to Expo users and already used by nitro-ui-navigation)
- **Native focus events sit alongside TanStack's enter/leave events.** A screen under a pushed screen stays mounted but blurred, so `onLeave` alone cannot express it. Governs R17, R18, R19. (session-settled: user-approved — chosen over relying only on `onEnter`/`onLeave`)
- **Pending behaviour is per route, defaulting to "push after `pendingMs`, otherwise wait for data".** Governs R24. (session-settled: user-approved — chosen over always pushing first)
- **Client middleware uses Start's builder style and compiles to `beforeLoad`.** No "after" phase. Governs R30–R34. (session-settled: user-directed — chosen over Start's server middleware: runs on device, typed into child context)
- **No server functions.** Governs R45. (session-settled: user-directed — chosen over Start's typed RPC: function IDs change on redeploy and break installed app versions)
- **One product, built in order:** core routing and navigators, then parallel routes, then screen options and events, then middleware, then data, preload and deep links. Each step ships with its docs and example coverage.
- **Upstream bugs are fixed upstream, not worked around in nitro-router.** Features they block stay gated until the fix ships. Governs R21, R35, R39.
- **The #932 and #933 fixes are developed as `bun patch` patches of nitro-ui-navigation applied in this workspace's example apps, then sent upstream as two PRs, #932 first.** nitro-router never forks the native stack, and an app-level patch covers only the app it is applied to, so R21, R35 and R39 stay gated in nitro-router until the upstream release. Governs R21, R35, R39, R43. (session-settled: user-directed — chosen over waiting for upstream before prototyping, and over forking the native stack into nitro-router: the prototype needs working resets now, and a fork would diverge from Nitro UI)
- **This release is an alpha.** Governs R41. (session-settled: user-directed — chosen over calling it a first stable version: Nitro UI itself is pre-1.0 and several features are gated on upstream fixes)
- **Build-time configuration is JSON options on the plugin's `app.json` entry; there is no `vite.config` and no TypeScript app config.** Nitro UI's app config schema drops unknown top-level keys and offers apps only `bundler.plugins` entries. Governs R2, R46, R47. (session-settled: user-directed — chosen over a `vite.config` or an `app.config.ts`: Nitro UI exposes neither to apps)
- **Entry files mirror TanStack Start:** `src/router.tsx` exports `getRouter()`, and the generator appends the `Register` declaration. nitro-router owns the app root. Governs R48, R50–R52. (session-settled: user-directed — chosen over users writing `declare module` and rendering a `RouterProvider` themselves: matches Start, and lets nitro-router own launch URL, splash and navigator mounting)
- **`src/routes/__root.tsx`, built with `createRootRouteWithContext`, is the app root, and there is no `app.ts`.** Global middleware is `__root`'s `middleware`, URL rewrites are `createRouter`'s `rewrite`, and deep-link prefixes are plugin options. Governs R13, R32, R38, R49, R50, R66, R67. (session-settled: user-directed — chosen over a separate `src/app.ts` with `createApp`: TanStack's root route already carries providers, typed context and global middleware, so a second config file had nothing left to hold)
- **The splash is configured in plugin JSON, runs on cold start only, and is never a route's pending UI.** A static OS launch layer is generated once, and an optional intro overlay renders above every navigator. Governs R40, R68–R70. (session-settled: user-directed — chosen over `__root`'s `pendingComponent`: router-core gives an invalidated match a pending delay of 0, so `router.invalidate()` on logout would replay the intro)
- **nitro-router ships its own Nitro module and native base classes, plus a `setup` / `splash` / `doctor` CLI that writes and checks only nitro-router's own native settings.** Apps switch `MainActivity` and `SceneDelegate` to nitro-router's subclasses with one line each. Governs R37, R71–R73. (session-settled: user-directed — chosen over waiting for incoming-URL events in Nitro UI's `Linking` module, and over an Expo-style native config system: Nitro UI has no CNG and strips unknown app.json keys, so nitro-router stays scoped to the settings it owns)
- **Typed env variables ship inside nitro-router as the bundler plugin `nitro-router/plugin/env` and the runtime `defineEnv` from `nitro-router/env`.** Nitro UI's bundler calls Rolldown directly and defines only `__DEV__` and `process.env.NODE_ENV`, with no `.env` loading or `import.meta.env`. Governs R74–R80. (session-settled: user-directed — chosen over a separate monorepo package or an upstream Nitro UI change)
- **The public API is split into subpaths:** `nitro-router` (routes, router, `Link`, `useNavigate`, `createMiddleware`, `openWindow`, `useWindow`), `nitro-router/state`, `nitro-router/activity`, `nitro-router/env`, `nitro-router/plugin`, `nitro-router/plugin/env` and `nitro-router/testing`. Governs R81. (session-settled: user-directed — chosen over a single root export: platform surfaces and test helpers stay out of apps that do not import them)
- **Navigation state restoration is opt-in and keyed on OS signals.** Android's `onSaveInstanceState` bundle and iOS's `stateRestorationActivity` decide whether the OS killed the app, so a user swipe-kill always starts fresh. Governs R82–R84. (session-settled: user-directed — chosen over nitro-router's own persisted storage: storage cannot tell an OS kill from a user kill)
- **Per-screen status bar and orientation are fixed in nitro-ui-navigation's screen controllers, as `bun patch` patches now and upstream PRs later.** This uses the same strategy as #932 and #933. Governs R87, R88. (session-settled: user-directed — chosen over app-level native code in nitro-router: the screen controllers own both)
- **`router.openUrl(url, { source })` is the single entry for deep links, notifications, shortcuts, widgets, Live Activities and Handoff. No push SDK is bundled.** Governs R89, R90. (session-settled: user-directed — chosen over one handler per surface: every surface gets the same filter, rewrite, stack building and guard rules)
- **App activity surfaces (shortcuts, widgets, Live Activities, Handoff and Spotlight) live in `nitro-router/activity`, with native widget and Live Activity UI left to the app.** Governs R91–R95. (session-settled: user-directed — chosen over leaving them to apps entirely, since Nitro UI covers none of them. The exact API shapes are proposed, not settled.)
- **Multi-window apps get one router per scene or window.** Governs R96. (session-settled: user-directed — chosen over one shared router: each window has its own navigation and restoration state)
- **OTA updates are a separate future product, not part of nitro-router.** Release builds compile React and the renderer to native code with Static Hermes, and Nitro UI has no bundle-source hook. (session-settled: user-directed — chosen over building OTA into the router)
- **Devtools run in the browser, fed over WebSocket.** The app sends router events to a bus hosted by nitro-router's dev-server plugin, and the panel is a TanStack Devtools shell at `http://localhost:<port>/__nitro-router`. It is enabled by plugin option `devtools: true` and removed from release builds. Governs R99–R104. (session-settled: user-directed — chosen over TanStack's DOM devtools panel, which cannot render on Hermes without a DOM)
- **Native UI components ship in `nitro-router/ui`, `nitro-router/ui/ios` and `nitro-router/ui/android`, with no Host wrapper.** Each component is a Nitro view in the same Yoga layout tree. Shared components answer to their main name and to both platform names. Platform-only components fail the build when they leak into the other platform's bundle. Governs R105–R115. (session-settled: user-directed — chosen over Expo UI's required `Host`, which stops Yoga layout at the boundary)
- **Native UI components use UIKit and Material Views by default, with SwiftUI only for one-off controls outside lists.** U31 measured SwiftUI hosting at about 15 times UIKit's layout cost in lists, and Compose needs a Gradle change Nitro UI lacks. The toolkit stays an internal detail that can change per component without breaking apps. Governs R105. (session-settled: user-approved — chosen over SwiftUI and Compose by default: measured hosting cost, and no Compose compiler in Nitro UI's Gradle setup)
- **i18n is source-first, ported from the user's accord i18n framework (inlined in rosa at `src/lib/i18n`).** Developers write English literals, ids are content hashes, catalogs are PO files per locale, and production builds rewrite `t('…')` to `t.id("<id>")`. The build half is `nitro-router/plugin/i18n` and the runtime half is `nitro-router/i18n`. Governs R116–R120, R123–R126. (session-settled: user-directed — chosen over accord's cookie-and-reload locale switch: a native app has no request cookie and must switch in place)
- **`t` and the theme are reached through hooks and the option-function argument, never through router context.** `useT()`, `useLocale()` and `useTheme()` serve components, and the `tab`, `screen` and `screenOptions` functions receive `{ t, theme }`. Governs R121, R122, R125, R130. (session-settled: user-directed — chosen over injecting `t` and `theme` into router context: context injection would complicate the router later)
- **The OS per-app language is the locale source of truth.** Governs R123. (session-settled: user-directed — chosen over nitro-router's own stored preference: Android 13+ and iOS already expose a per-app language setting the user can change outside the app)
- **Theming is `defineTheme` in `src/theme.ts`, in React Navigation's theme shape plus typed tokens, registered through the generated route-tree footer.** Navigators apply it natively. Governs R127–R132. (session-settled: user-directed — chosen over app-managed styling per screen: native bars and tabs need the colours to come through the navigators)
- **Push and local notifications ship in nitro-router as `nitro-router/notifications` and `nitro-router/plugin/notifications`, typed against the route tree, with Android FCM push and a per-route `notification` option both in the alpha.** A notification tap goes through the deep-link pipeline, so middleware and auth redirects apply. Governs R133–R142. (session-settled: user-directed — chosen over leaving notifications to apps or a separate SDK: Nitro UI has no notification APIs, and taps must route like deep links)
- **In-app toasts render in a native overlay window above every navigator, exposed as `toast` in `nitro-router/ui`.** Governs R143–R150. (session-settled: user-directed — chosen over a JS view inside the current screen: an overlay window survives navigation)
- **Toast defaults are configured once, in `__root`'s `toast` option, with per-route overrides.** Governs R146–R149. (session-settled: user-directed — chosen over a `toast` key in `defineTheme` and over repeating options per call: the root config can read theme colours through `{ theme }` and re-evaluates on light and dark changes)
- **Telemetry is router events sent to vendors through adapters, configured in `__root`'s `telemetry` option and off by default.** Sentry and PostHog are the only built-in adapters in the alpha, and everything else uses the public adapter interface. Governs R151–R162. (session-settled: user-directed — chosen over a separate config file and over bundling more vendors: `__root` is the app's only root config, and an absent option must ship no telemetry code)
- **Native crash reporting is in the alpha, started natively at launch from a build-time `nitro-router/plugin/telemetry` entry.** `__root` runs too late for crashes before the bundle loads or inside Hermes. Governs R158–R160. (session-settled: user-directed — chosen over JS-only error reporting: crashes before JS and in Static-Hermes-compiled code would go unreported)
- **Every leaf screen is tracked by default, keyed by route id, and a route opts out with `telemetry: { track: false }`.** Governs R154, R155. (session-settled: user-directed — chosen over opt-in tracking per route)
- **JavaScript runs headless for background work on both platforms, so scheduled tasks and silent pushes are in the alpha.** iOS already runs the bundle in `didFinishLaunching`, before any scene connects. Android gets a process-scoped JS runtime host owned by the `Application`, shipped as a `bun patch` and proposed upstream as a protected or pluggable runtime provider on `NitroActivity`. Governs R163–R165, R170. (session-settled: user-directed — chosen over keeping background JS out of the alpha: the earlier "no headless runtime" assessment was wrong for iOS, and Android needs only a runtime-ownership change)
- **Background tasks are files under `src/tasks/`, discovered by the plugin like routes, each declared with `defineTask`.** Governs R166–R169. (session-settled: user-directed — chosen over imperative registration at startup: iOS requires task handlers to be registered in `didFinishLaunching`, before app code would run them)
- **The database layer is an offline-first local data layer: Turso's embedded SQLite in local-only mode by default, Drizzle ORM pinned to the 1.0 release candidate, and TanStack DB as the reactive layer, shipped as `nitro-router/db` and `nitro-router/plugin/db`.** Every route works with no network. Sync to a server is optional and pluggable, either through Turso's `push()`/`pull()` to Turso Cloud or through the app's own API with an MMKV-backed outbox. Neither is required. Governs R174–R181, R183, R184. (session-settled: user-directed — chosen over a cloud-sync product and over Drizzle's stable 0.45 line, which has no Turso Database driver: the database exists for offline work)
- **Offline behaviour is a route option with a `__root` default, plus Query-based offline mutations for apps without the database layer.** Governs R171–R173. (session-settled: user-directed — chosen over app-level offline handling: network-only routes need a consistent offline state)
- **Five example apps ship under `packages/examples/`: `notes-offline`, `settings`, `chat`, `todo-rest` and `kitchen-sink`.** Governs R43, R182. (session-settled: user-directed — chosen over a single example app: each stack, from Turso to plain REST, needs a working reference)
- **The router does not do authentication. It provides the native pieces every provider needs, one adapter interface, and three built-in adapters: WorkOS, Better Auth and generic OIDC.** Clerk is dropped from scope. Governs R185–R196. (session-settled: user-directed — chosen over bundling provider logic and over a Clerk adapter: any provider can connect through the interface, and Clerk's mobile SDK depends on Expo while `clerk-js` expects a browser)
- **Biometric unlock is in the alpha: the session can sit behind Face ID, Touch ID or BiometricPrompt, the app locks after time in the background, and sensitive routes can ask on each entry.** Governs R201–R207. (session-settled: user-directed — chosen over leaving biometric unlock out of the alpha)
- **Web links (universal links and App Links) are opt-in per route, and custom-scheme links reach every route not excluded.** Governs R197–R199. (session-settled: user-directed — chosen over exposing every route to web links: web domains are public, while the custom scheme is the app's own)
- **Styling is built in-house, free and open source, as a standalone workspace package (`packages/style`) that works in any Nitro UI app, and nitro-router re-exports it as `nitro-router/style`, `nitro-router/plugin/tailwind` and `nitro-router/plugin/stylex`.** Router-only integration (theme sharing, `nitro-router/ui` default styles, the devtools panel) stays in nitro-router. Governs R208–R222. (session-settled: user-directed — chosen over NativeWind and Uniwind, which are Metro and Babel transforms targeting React Native and, for Uniwind, paywall core features: Nitro UI is not React Native, and no part of this may be paid)
- **Tailwind v4 and StyleX are both in the alpha, as two front ends over one CSS-to-native core.** Governs R215–R219. (session-settled: user-directed — chosen over shipping Tailwind alone)
- **Permissions, in-app purchases, feature flags, secure screens, sheet detents, search indexing, a header search bar, sharing, route forms, accessibility and device helpers are all in the alpha.** Each is native code nitro-router owns or a thin router integration, since Nitro UI has none of them. Governs R223–R256. (session-settled: user-directed — chosen over leaving them to apps; force-update gates, App Clips and Instant Apps, scaffolding, codemods and route-aware end-to-end flows were not picked and are deferred)
- **In-app purchases use StoreKit 2 and Play Billing directly, with no external service in the alpha.** An adapter interface exists for services such as RevenueCat later. Governs R227–R232. (session-settled: user-directed — chosen over bundling a purchases service)
- **Route forms are built on TanStack Form, and keyboard handling builds on Nitro UI's own keyboard APIs.** Governs R247–R249. (session-settled: user-directed — chosen over a custom form library and over reimplementing keyboard tracking)
- **A video intro lives in its own package, `packages/splash`.** Apps without a video intro never build its native code. Governs R70. (session-settled: user-directed — chosen over putting video playback in nitro-router's own module: image intros need no native code)
- **Route files may have `.ios` and `.android` variants, and platform suffixes resolve for every app import.** A route that exists on one platform only becomes a not-found stub on the other by default. Governs R53–R59. (session-settled: user-directed — chosen over no platform files, and over Expo Router's rule that a shared file must always exist: Nitro UI has no web target, so a shared file is not needed)
- **Parallel routes (slots), modelled on Next.js, are nitro-router's first original API.** Intercepting routes are out. Governs R60–R65. (session-settled: user-directed — chosen over modelling side panes and persistent players as hand-wired screens: slots give each pane its own typed routes, stack, loaders and errors; native `presentation: 'modal'` already covers interception's main use)
- **Every convention path is configurable, Start-style, and tsconfig `paths` aliases get platform resolution.** Apps can rename `src/routes` (for example to `app`), colocate `modules/` and `__tests__/` beside routes with `routeFileIgnorePattern`, and move the theme, flags and tasks entries. Every path resolves from `srcDirectory` as TanStack Start does. `routerEntry` resolving from `srcDirectory` is a breaking change accepted for the alpha. Governs R1, R46, R59, R74, R119, R127, R166, R215, R233, R257–R259. (session-settled: user-directed, 2026-12-05 — chosen over fixed `src/` conventions and over leaving aliased imports without `.ios`/`.android` resolution)

### Actors

- A1. App developer: writes route files, layouts, slots, middleware, `router.tsx`, `__root.tsx` and screens in a Nitro UI app.
- A2. App user: taps, swipes back, switches tabs and opens deep links on a device.
- A3. Operating system: pops screens (back gesture, Android back), delivers launch and incoming URLs.
- A4. Nitro UI dev server and bundler: runs the route generator plugin and reloads on file changes.

### Requirements

**File-based routing and generation**

- R1. Routes are declared as files under a configurable routes directory using TanStack Router's file conventions (`__root`, pathless `_layout`, `$param`, groups, index routes). The routes directory is `routesDirectory`, resolved from `srcDirectory`, and `routeFileIgnorePattern` keeps colocated files such as `modules/` and `__tests__/` out of the route tree (amended 2026-12-05 by R257).
- R2. A Nitro UI bundler plugin, registered in `app.json` `bundler.plugins` as `"nitro-router/plugin"` or `["nitro-router/plugin", { ...options }]`, generates the route tree and regenerates it when route files are added, changed or removed while the dev server runs.
- R3. The generated tree imports `createFileRoute` and related APIs from `nitro-router`, never from `@tanstack/react-router`.
- R4. The package depends on `@tanstack/router-core` and never requires `react-dom` or `@tanstack/react-router` at runtime.
- R5. Route options extend `createFileRoute` through module augmentation, so all standard TanStack route options keep working with their TanStack meaning.
- R46. Build-time settings are JSON options on the plugin entry: `srcDirectory`, `routesDirectory`, `routeFileIgnorePattern`, `routeFileIgnorePrefix`, `generatedRouteTree`, `routerEntry`, `themeEntry`, `flagsEntry`, `tasksDirectory`, `platformRoutes`, `linking` (deep-link prefixes, URL schemes and associated domains) and `splash` (R68). Every path option resolves as R257 describes. No other config file is read (amended 2026-12-05 by R257).
- R47. `routeTree.gen.ts` is written to disk so the editor and `tsc` see the route types.

**Entry and app root**

- R48. `src/router.tsx` exports `getRouter()`, which returns `createRouter({ routeTree, context, ...options })` accepting TanStack's router options (`defaultPreload`, `defaultPendingMs`, `defaultPendingMinMs`, `defaultPendingComponent`, `defaultErrorComponent`, `rewrite`, and so on). `context` is type-checked against the root route's `RouterContext`.
- R49. `src/routes/__root.tsx` exports `Route = createRootRouteWithContext<RouterContext>()({ ... })` as the app's root layout: providers (Query, theme and so on), auth for typed context, and an `<Outlet />`. Its `middleware` is the global middleware, and context flows from `RouterContext` through middleware and `beforeLoad` additions to every child.
- R50. Developers never write `declare module` for nitro-router. The generator appends to `routeTree.gen.ts` a `Register` declaration on `nitro-router` whose `router` type comes from `getRouter`, so links, hooks and middleware context are typed.
- R51. nitro-router owns the app root: it calls `getRouter()`, reads the launch URL, runs the splash (R40) and mounts the navigators. Developers do not render a router provider.
- R52. The app's entry file is a one-line `src/index.tsx` that imports `nitro-router/entry`.

**Navigators**

- R6. A layout route selects its native container with a `navigator` option: `stack`, `tabs` or `split`.
- R7. Children of a navigator layout become that navigator's screens; a child of a `tabs` layout becomes a tab with its own independent stack history.
- R8. A layout can set `screenOptions` as defaults for all its child screens.
- R9. Native-initiated navigation (back gesture, Android back button, sheet dismissal, tab switch) updates router state so router location and native screens never disagree.
- R10. Router-initiated navigation maps to the native action that matches the target: push, pop, tab switch, modal or sheet presentation, or stack reset.
- R11. A leaf route with `presentation: 'modal'` or `'sheet'` is presented over the nearest root stack.
- R66. `__root` is itself a navigator, `stack` by default, so a `presentation: 'modal'` route anywhere is presented over the whole app, tabs included.
- R67. `__root`'s `errorComponent` and `notFoundComponent` are the global fallbacks. The one-platform stub route (R57) and unmatched deep links render them unless a closer route defines its own.

**Platform route variants**

- R53. A route file may have `.ios.tsx` and `.android.tsx` variants alongside or instead of a shared `.tsx` file. In each platform build the platform file wins over the shared file. Layouts may have variants too.
- R54. Each platform bundle contains only that platform's route tree. The on-disk `routeTree.gen.ts` describes both platforms for types.
- R55. A route's variants must agree on path, params and search types, and `navigator`. A mismatch is a type error. Component, screen options, loader, middleware and events may differ.
- R56. A route with variants for both platforms needs no shared file.
- R57. The plugin option `platformRoutes: 'error' | 'notFound'` governs a route that exists on one platform only. With the default `'notFound'`, the other platform gets a route that throws `notFound()`, so typed links and deep links still work and that platform shows the not-found screen.
- R58. With `platformRoutes: 'error'`, a one-platform route fails the dev server and the build with a message naming the file and the ways to fix it.
- R59. `.ios` and `.android` suffixes resolve for every app import, not only routes, including imports through tsconfig `paths` aliases (R259). The docs show the `tsconfig` `moduleSuffixes` setting that makes the editor resolve iOS files by default (amended 2026-12-05 by R259).
- R257. Every convention path is a `nitro-router/plugin` option, named and resolved as TanStack Start does: `srcDirectory` (default `src`, relative to the app root), and relative to it `routesDirectory` (`routes`), `generatedRouteTree` (`routeTree.gen.ts`), `routerEntry` (`router.tsx`), `themeEntry` (`theme.ts`), `flagsEntry` (`flags.ts`) and `tasksDirectory` (`tasks`). Files are `*Entry` and folders are `*Directory`, and TanStack's own option names are unchanged. Path options of the other `app.json` entries (env `schema`, tailwind `css`, i18n `catalogsDir` and any later plugin path) resolve from the same `srcDirectory`, and `.env*` files stay at the app root. `themeEntry`, `flagsEntry` and `tasksDirectory` auto-detect their default when unset (`.ts` or `.tsx` for theme and flags), fail the build naming the path when set but missing, and turn detection off when `false`. `routerEntry` resolves from `srcDirectory`, not from the generated tree. With no options set, behaviour is unchanged. `nitro-router setup --routes <dir>` writes the folder and the options, and `doctor` warns about near-miss names (`themes.ts`, `task/`, `flag.ts`) under `srcDirectory`.
- R258. `routeFileIgnorePattern` (a regex, no default) has TanStack's semantics, matched against the path relative to `routesDirectory`. It applies to route scanning, slot scanning, the generator and platform variant resolution. Ignored files are ordinary modules: never routes, never not-found stubs, and their `.ios` and `.android` variants resolve like any other import. `doctor` warns about route-shaped files the pattern hides.
- R259. Imports through tsconfig `paths` aliases get the same `.ios` and `.android` resolution as relative imports. The patterns are read from the app's tsconfig, following `extends`. Aliased imports into the routes directory get the same not-found stub handling as relative ones, respecting R258. Bare package imports are never retried. Tests and `nitro-router/testing` resolve aliases the same way, and the `setup` template writes `"paths": { "@/*": ["./src/*"] }` next to `moduleSuffixes`.

**Parallel routes (slots)**

- R60. A `@name` folder under a layout defines a named slot. It is not a URL segment. A layout's `children` is its implicit slot, and the layout reads its typed slots with `Route.useSlots()`.
- R61. Each slot keeps its own active route and stack. In-app navigation changes only the slot it targets, and other slots keep their current screens.
- R62. On cold start or a deep link, a slot the URL does not match renders that slot's `default.tsx`. A named slot that can be unmatched must have a `default.tsx`, or generation fails.
- R63. Each slot has its own pending and error states.
- R64. `navigate({ to, slot })` and the matching `Link` prop target a slot, and are type-checked against that slot's routes.
- R65. Slots work inside `split` navigators (for example `@sidebar` and `@detail` columns), and as persistent UI with its own stack (for example a mini player). A `tabs` layout can show one of its slots as the tab bar's accessory: `UITabBarController.bottomAccessory` on iOS 26 and later, a bar placed directly above the Material bottom navigation on Android, so a mini player sits above the tabs rather than in a box under them (amended 2026-12-05, user-directed).

**Screen options**

- R12. A route can set static `screen` options, either as an object or as a function receiving typed `params` and `loaderData`.
- R13. Option values that are components (`headerTitle`, `headerRight`, tab icons, …) render inside the route's match context, within the React tree under `__root` and every ancestor layout, so they can call that route's hooks and use the providers those layouts render (Query, theme, auth).
- R14. `Route.useScreenOptions` lets a screen component set options from component state; updates apply before the frame is shown.
- R15. `screen`, `screenOptions` and `useScreenOptions` accept only the option keys valid for the route's parent navigator, enforced by types.
- R16. Option names and meanings match React Navigation's (`title`, `headerRight`, `headerLargeTitle`, `presentation`, `tabBarBadge`, …).
- R17. Precedence, lowest to highest: layout `screenOptions`, then route `screen`, then `useScreenOptions`.

**Native events**

- R18. Routes accept `onFocus` and `onBlur`, firing when the screen becomes or stops being the visible top screen, including on tab switches; `useFocusEffect` and `useIsFocused` expose the same to components.
- R19. TanStack's `onEnter`, `onStay` and `onLeave` keep their meaning: entering or leaving the matched route tree.
- R20. Routes accept `onTransitionStart` and `onTransitionEnd` for native push, pop and presentation animations.
- R21. Routes accept `onBeforeRemove`, which can cancel removal by back gesture, back button or sheet dismissal; `usePreventRemove` exposes the same to components.
- R22. Tab routes accept `onTabPress` and `onTabLongPress`.

**Data and loading**

- R23. TanStack's typed params, `params.parse`/`stringify`, `validateSearch` (Standard Schema), search middlewares, `loader`, `loaderDeps`, `staleTime`, `gcTime`, `shouldReload`, `router.invalidate()`, `defer`, `errorComponent`, `notFoundComponent`, `notFound()` and `onCatch` work unchanged.
- R24. Each route chooses whether a navigation whose loader is pending pushes immediately with `pendingComponent` or waits for data before pushing; the default pushes after `pendingMs` elapses and otherwise waits.
- R25. A typed `Link` component and `useNavigate` accept only valid paths, params and search for the registered route tree.
- R26. `Link` with intent preload starts loading on press-in; viewport preload starts when the item becomes visible in a list.
- R27. TanStack Query works through router context, with `ensureQueryData` in loaders, and is documented and covered by an example.
- R28. Going back to a screen reuses cached loader data according to its `staleTime`, without refetching by default.
- R29. `useBlocker` is supported and backs `onBeforeRemove` (R21).

**Middleware**

- R30. `createMiddleware()` builds middleware with Start's builder shape: `.middleware([deps])` and `.handler(({ context, location, next }) => next({ context }))`.
- R31. Routes accept `middleware: [...]`; a layout's middleware applies to every route beneath it.
- R32. Global middleware on `__root` (R49) runs first, then route middleware runs parent to child and in array order. All of it runs before any loader, on every navigation into the subtree including back navigation.
- R33. Context added through `next({ context })` is typed in the route's and all descendants' `beforeLoad`, `loader` and components.
- R34. Throwing `redirect()` or `notFound()` from middleware stops the chain.
- R35. A middleware redirect resets the native stack and tabs by default, so the user cannot swipe back into a protected screen.
- R36. A redirect can instead present its target as a modal (`presentation: 'modal'`) over the current stack.

**Deep links and launch**

- R37. The app reads the URL it was launched with and receives URLs while running, on iOS (custom scheme and universal links) and Android (custom scheme and app links), for the prefixes listed in the plugin options' `linking` (R46).
- R38. Incoming URLs pass through the `rewrite` option of `createRouter` before matching, so external URL shapes can map to internal routes.
- R39. A deep link builds the full native stack for the target (for example list then detail), not only the target screen.
- R40. On cold start the splash stays visible until the first navigation, including root middleware and blocking loaders, is ready and any configured intro has finished. It then fades into the first screen. It never reappears on `router.invalidate()` or any later navigation.
- R68. The splash is configured in the plugin options: `splash: { backgroundColor, image, dark: { backgroundColor, image }, intro: { video, resizeMode, until: 'ended', minDurationMs?, maxDurationMs, respectReduceMotion } }`.
- R69. `bunx nitro-router splash` generates the static launch layer from that JSON, once: iOS `launch_screen.storyboard`, the Android `Theme.SplashScreen` style, and their assets. The developer commits the result.
- R70. An intro is an overlay rendered above all navigators, never a route. It plays on cold start only, skips under reduced motion when `respectReduceMotion` is set, starts on a frame matching the static launch layer, and finishes at its end (`until: 'ended'`) or after `minDurationMs`, capped by `maxDurationMs`. Image intros need no native code. Video intros need the separate `packages/splash` module.

**Workspace, docs and examples**

- R41. The repository is a Bun workspaces + Turborepo monorepo with `apps/router` (the `nitro-router` package), `apps/docs`, `packages/examples/*` and `packages/ts-config`, following the layout and tooling of the loom repository.
- R42. The docs site covers installation, `app.json` plugin options, the `setup` / `splash` / `doctor` CLI, entry files and `__root`, file conventions, platform variants, navigators, slots, screen options, events, middleware, data loading, deep links, and migrating from Expo Router.
**Typed environment variables**

- R74. A separate `app.json` entry, `["nitro-router/plugin/env", { "prefix": "NITRO_PUBLIC_", "schema": "./src/env.ts" }]`, enables env loading on its own, independently of `nitro-router/plugin`. `schema` resolves from `srcDirectory`, and `.env*` files stay at the app root (amended 2026-12-05 by R257).
- R75. `defineEnv` from `nitro-router/env` declares the public variables with Standard Schema validators (Zod, Valibot, ArkType), for example `export const env = defineEnv({ public: { NITRO_PUBLIC_API_URL: z.url() } })`, and exposes them fully typed.
- R76. Values load from `.env`, `.env.local`, `.env.[mode]` and `.env.[mode].local` with Vite's precedence, plus `.env.ios` or `.env.android` chosen by the build's platform. Process environment variables override file values.
- R77. Only variables with the configured prefix (default `NITRO_PUBLIC_`) reach the bundle. All others are ignored, because the JS bundle ships to the device and can be extracted.
- R78. Values are inlined at build time, so branches that depend on them are removed when unused.
- R79. Validation runs when the dev server starts and when a release bundle is built. A missing or invalid value fails `bun run start` and the release build with a message naming the variable and the problem.
- R80. While the dev server runs, editing an env file reloads the app.

**Platform integration**

- R81. The package exposes these subpaths:
  - `nitro-router`: `createFileRoute`, `createRootRouteWithContext`, `createRouter`, `Link`, `useNavigate`, `createMiddleware`, `openWindow`, `useWindow`.
  - `nitro-router/state`: `useAppState`, `useAppStateEffect`, `useScreenActive`.
  - `nitro-router/activity`: shortcuts, widgets, Live Activities, Handoff and Spotlight.
  - `nitro-router/env`: `defineEnv`.
  - `nitro-router/plugin` and `nitro-router/plugin/env`.
  - `nitro-router/testing`: `renderRouter` and the harness helpers.
  - `nitro-router/devtools`: the devtools client and on-device overlay.
  - `nitro-router/ui`, `nitro-router/ui/ios` and `nitro-router/ui/android`: native UI components.
  - `nitro-router/i18n` and `nitro-router/plugin/i18n`: translation runtime and build plugin.
  - `nitro-router/theme`: `defineTheme` and `useTheme`.
  - `nitro-router/notifications` and `nitro-router/plugin/notifications`: push and local notifications.
  - `nitro-router/telemetry`, `nitro-router/telemetry/sentry`, `nitro-router/telemetry/posthog` and `nitro-router/plugin/telemetry`: telemetry and its adapters.
  - `nitro-router/tasks`: `defineTask`, `finishInBackground` and `transfers`.
  - `nitro-router/auth`, `nitro-router/auth/workos`, `nitro-router/auth/better-auth` and `nitro-router/auth/oidc`: native auth pieces, `createAuth`, `requireAuth` and the built-in adapters.
  - `nitro-router/style`, `nitro-router/plugin/tailwind` and `nitro-router/plugin/stylex`: re-exports of the standalone styling package.
  - `nitro-router/permissions` and `nitro-router/plugin/permissions`, `nitro-router/purchases`, `nitro-router/flags`, `nitro-router/share`, `nitro-router/form` and `nitro-router/device`.
  - `nitro-router/db` and `nitro-router/plugin/db`: Turso, Drizzle and TanStack DB integration.
- R82. `createRouter({ restoreState: { enabled, maxAgeMs } })` turns on navigation state restoration. A route with `restore: false` is excluded, and restoration stops at its parent.
- R83. Restoration saves every navigator's location (stacks, tabs, slots, modals) as URLs plus a timestamp: in the Activity's saved-instance bundle on Android, and as the scene's `stateRestorationActivity` on iOS. It restores only when the OS killed the app, never after a user swipe-kill, and never when the saved state is older than `maxAgeMs`.
- R84. Restoration navigates through the normal pipeline (middleware, `beforeLoad`, loaders, stack building), so auth guards still apply. A launch deep link or notification wins over restored state, which wins over the initial route.
- R85. `nitro-router/state` exposes `useAppState()` (`'active' | 'inactive' | 'background'`), `useAppStateEffect(cb)` and `useScreenActive()` (focused and active), and the router emits `onAppStateChange`. State is tracked per scene or window.
- R86. When the router context holds a TanStack Query `queryClient`, its `focusManager` follows app state automatically.
- R87. Screen options `statusBarStyle`, `statusBarHidden` and `statusBarAnimation` (React Navigation names) set the status bar per screen, also through `useScreenOptions`.
- R88. Screen option `orientation`, with a router-wide default through `createRouter`'s `defaultScreenOptions`, requests an orientation per screen. The docs state it is a request: Android 16 ignores orientation locks on screens of 600dp or wider for SDK 36 targets, and iPad multi-window does not lock.
- R89. `router.openUrl(url, { source })` is the one entry point for deep links, notification taps, shortcuts, widgets, Live Activities and Handoff. It applies the filter, the rewrite, matching and full stack building, then the reset and present rules (R35, R36). `source` reaches middleware and `onEnter` through location state.
- R90. `createRouter({ linking: { getInitialUrl, filter } })` is the runtime half of linking. `getInitialUrl` lets an app supply a launch URL, such as a notification tap, and the cold-start splash waits for it with a timeout. `filter` keeps URLs such as OAuth redirects (`/auth/callback`) away from routing. No push SDK is bundled.
- R91. Static shortcuts come from plugin options (`shortcuts: [{ id, title, icon, to }]`) and are written by `setup`. `setShortcuts` and `clearShortcuts` set dynamic ones with typed `to` and `params`. A shortcut tap reaches `openUrl` with `source: 'shortcut'`, on cold start and while running.
- R92. `setWidgetData(key, json)` writes to shared App Group storage. `reloadWidgets(kind?)` asks the OS to refresh widgets, and `widgetUrl({ to, params })` builds typed deep links for widget taps. Widget UI stays native and app-owned.
- R93. `LiveActivity.start(name, { state, url })` returns a handle with `update()` and `end()`: ActivityKit with a JSON content state on iOS, and a Live Update (a progress-style ongoing notification on Android 16, plain ongoing notification before it) on Android. The UI is native and app-owned.
- R94. `useUserActivity({ title, to, params, handoff, spotlight })` publishes the focused screen for Handoff and Spotlight on iOS. Continuing it reaches `openUrl`.
- R95. `setup` writes the App Group, `NSSupportsLiveActivities` and widget receiver metadata from plugin options, and adds `UIApplicationSupportsMultipleScenes` only when `multiWindow: true`.
- R96. Each scene or window gets its own router from `getRouter()`, while module-scope singletons such as a `QueryClient` are shared. `openWindow({ to, params })` opens a new window (iPadOS scene activation, Android new-document task beside the current one) and falls back to navigating. `useWindow()` returns `{ id, isPrimary }`.
- R97. On Android the predictive-back peek animation plays for every back gesture unless removal is prevented. A started-then-cancelled gesture leaves router and native state unchanged.
- R98. `nitro-router/testing` provides `renderRouter({ routeTree, initialUrl, context })` for nitro-ui-harness on a real simulator or emulator, plus these helpers:
  - `waitForStable`, `location`, `stack`, `tab` and `slots` to read state.
  - `expectInSync`, which asserts router state equals the native stack across every navigator.
  - `nativeBack`, `swipeBack({ cancel })`, `dismissSheet`, `switchTab`, `openUrl`, `killAndRestore` and `setAppState` to drive the app.

**Devtools**

- R99. With plugin option `devtools: true`, the app streams router events over WebSocket to a bus hosted by nitro-router's dev-server plugin. A browser page at `http://localhost:<port>/__nitro-router` shows them in a TanStack Devtools shell. Devtools code is absent from release builds.
- R100. The Navigators panel shows a live tree of stacks, tabs, slots and modals per window, with router-against-native sync status and mismatches highlighted.
- R101. The Routes panel shows the file tree, the navigator of each layout, platform variants, and slots with their `default.tsx`. The Matches panel shows params, search, context, loader data, and stale and pending status.
- R102. The Timeline panel lists navigations with their `source`; middleware, `beforeLoad` and loader timings; redirects; focus, blur, enter and leave events; and native-initiated pops.
- R103. The Linking panel sends a URL to the device as a deep link, notification or shortcut, including as a simulated cold start. The Actions panel triggers invalidate, reset, kill-and-restore and app-state changes. The Env panel shows public env values and the file each came from.
- R104. An on-device overlay shows the current URL and stack breadcrumb. It is toggled from the browser panel until Nitro UI's dev menu supports custom items.

**Native UI**

- R105. `nitro-router/ui` provides shared native components, each a Nitro view laid out by Yoga in the same tree as the rest of the app, with no Host wrapper.
- R106. Each shared component is importable under its main name and its platform names, which are re-exports of the same component with the same props and types:
  - Button (iOS Button; Android Button, IconButton for icon-only)
  - Switch (Toggle / Switch)
  - Slider (Slider / Slider)
  - Alert (Alert / AlertDialog)
  - ActionSheet (ConfirmationDialog / Material dialog with actions)
  - BottomSheet (BottomSheet / ModalBottomSheet)
  - DatePicker (DatePicker / DateTimePicker)
  - Menu (Menu / DropdownMenu)
  - ContextMenu (ContextMenu / long-press DropdownMenu)
  - Picker (menu-style Picker / ExposedDropdownMenuBox)
  - SegmentedControl (segmented Picker / SegmentedButton)
  - ProgressView (ProgressView / progress indicators and LoadingIndicator)
  - TextField (TextField and SecureField via `secure` / TextField)
  - SearchBar (searchable field / SearchBar and DockedSearchBar via `docked`)
  - Divider
  - Icon (SF Symbol / Material Symbol via `icon={{ ios, android }}`)
  - Label
  - Pager (paged TabView / HorizontalPager)
  - Form, Section and ListItem
- R107. An optional lint rule enforces main names.
- R108. Shared props carry the semantics both platforms share (`title`, `onPress`, `disabled`, `role`, `icon`, `loading`, `size` and so on). `ios={}` and `android={}` props carry typed platform options and win on conflict. The bundler strips the other platform's prop object at build time.
- R109. Button, Menu items and ContextMenu items accept `to` and `params`, typed against the route tree, and preload on press-in.
- R110. Screen options `headerRightItems` (`[{ icon, onPress, menu }]`) and a bottom toolbar option render real native bar items: `UIBarButtonItem`s, including iOS 26 Liquid Glass toolbars, and Material top-bar actions.
- R111. `nitro-router/ui/ios` provides ColorPicker, Gauge, ControlGroup, DisclosureGroup, Popover, SwipeActions and Overlay.
- R112. `nitro-router/ui/android` provides Badge, BadgedBox, Card, Chip, Checkbox, RadioButton, FloatingActionButton, Snackbar, Tooltip, ToggleButton, SplitButtonLayout, Surface, Carousel and Material theming (`MaterialTheme`, colors and shapes).
- R113. A platform-only component must be imported in a `.ios.tsx` or `.android.tsx` file or behind `Platform.OS`. If one remains in the other platform's bundle after dead-code elimination, the build fails and names the file.
- R114. Layout aliases over Nitro UI's `View`: HStack, VStack, ZStack, Row, Column, Box, FlowRow and Spacer. LazyHStack, LazyVStack, LazyRow and LazyColumn map to Nitro's `List` where virtualization matters.
- R115. Navigation containers, links, text, images, lists, scroll views and refresh controls come from the router and Nitro UI, not `nitro-router/ui`. That covers NavigationStack, TabView, NavigationSplitView, NavigationBar, TopAppBar, toolbars, Link, Text, Image, List, ScrollView, PullToRefreshBox and Namespace.

**Internationalization**

- R116. Developers write English literals with `t('Hello {name}', { name })` and ICU syntax. Each message's id is a 6-character SHA-512 digest of its source, and an explicit `id` is needed only to tell apart identical source strings.
- R117. Catalogs are PO files, one per locale. A missing or fuzzy translation renders the formatted English source.
- R118. Production builds rewrite every extracted `t('…')` to `t.id("<id>")`, so English source strings do not ship in non-English lookups.
- R119. An `app.json` entry `["nitro-router/plugin/i18n", { sourceLocale, locales, catalogsDir, include }]` enables i18n on its own. Catalogs are bundled, and each is parsed only when its locale is first used. `catalogsDir` resolves from `srcDirectory` (amended 2026-12-05 by R257).
- R120. `nitro-router i18n extract`, `check` and `translate --provider ./adapter.ts` update catalogs, check drift and ICU arguments without writing, and fill translations through an explicitly supplied adapter.
- R121. `useT()` returns the translator, and `useLocale()` returns `{ locale, setLocale }`. The `tab`, `screen` and `screenOptions` functions receive `{ t }` as an argument, for example `tab: ({ t }) => ({ title: t('Notes') })`, which is the only entry point outside hooks. `t` is not in router context, so `beforeLoad`, loaders, middleware and `useRouteContext()` do not provide it.
- R122. `setLocale(next)` loads that locale's catalog, re-renders the translation provider, and re-evaluates the `tab`, `screen` and `screenOptions` functions, so native headers and tabs retitle with no reload and no lost navigation. `locale` and `setLocale` are typed to the configured `locales`.
- R123. The OS per-app language is the locale source of truth: `LocaleManager` on Android 13+ and the per-app language on iOS. `setLocale` writes to it, and older Android falls back to app storage.
- R124. `nitro-router setup` writes Android `locales_config.xml` and iOS `CFBundleLocalizations` from `locales`. It can also localize the app name and permission strings (`InfoPlist.strings`, `strings.xml`) from the catalogs.
- R125. Extraction and the production rewrite recognize `t` from `useT()` results and from the `{ t }` argument of `screen`, `tab` and `screenOptions` functions.
- R126. Plural rules, relative time and date formatting work on iOS and Android through Hermes `Intl`.

**Theming**

- R127. The theme entry (`themeEntry`, default `theme.ts` or `theme.tsx` under `srcDirectory`, amended 2026-12-05 by R257) exports `defineTheme({ light, dark, android: { dynamicColor }, tokens })`, using React Navigation's theme colors (`primary`, `background`, `card`, `text`, `border`, `notification`) plus custom typed `tokens`.
- R128. A colour value may be a per-platform system colour, such as `{ ios: 'systemBackground', android: 'surface' }`.
- R129. The theme is registered through the generated route-tree footer, so its tokens are typed with no `declare module`.
- R130. `useTheme()` returns `{ colors, tokens, colorScheme, setColorScheme }`. `setColorScheme` takes `'system' | 'light' | 'dark'`, is built on Nitro UI's Appearance, and the choice persists. Route option functions receive `{ theme }`. The theme is not in router context.
- R131. Navigators apply the theme natively (`UINavigationBarAppearance` and `UITabBarAppearance` on iOS, Material colours on Android), and Android `dynamicColor` uses the system's dynamic palette.
- R132. `nitro-router/ui` maps the theme to `MaterialTheme` and to iOS tint and semantic colours, and the splash configuration can take its colours from the theme.

**Notifications**

- R133. An `app.json` entry `["nitro-router/plugin/notifications", { "ios": { "mode", "provisional" }, "android": { "provider": "fcm", "channels": [...] } }]` enables notifications. FCM push is opt-in through `provider`, and local notifications work without it.
- R134. `nitro-router setup` writes the native configuration from those options:
  - iOS: the `aps-environment` entitlement, the `remote-notification` background mode, a `NitroRouterAppDelegate` subclass for token callbacks, and a `UNUserNotificationCenter` delegate.
  - Android: the `POST_NOTIFICATIONS` permission, the configured channels, a FirebaseMessagingService, and the google-services Gradle wiring.

  `doctor` reports a missing `google-services.json` when FCM is configured.
- R135. `notifications.requestPermission()` resolves to `'granted' | 'denied' | 'provisional'`. `getPushToken()` resolves to `{ type: 'apns' | 'fcm', token }`, and `onTokenChange(cb)` reports rotations.
- R136. `notifications.schedule({ title, body, to, params, trigger, channel, badge, actions })` schedules a local notification. `to` and `params` are typed against the route tree like `Link`. `trigger` is `{ at }`, `{ seconds }` or `{ repeat: 'daily', hour }`, and actions may take text input. `cancel(id)` and `setBadge(n)` exist.
- R137. A notification's payload carries a `url`. Tapping it calls `router.openUrl(url, { source: 'notification' })`, so `linking.filter`, rewrites, middleware and stack building apply (R89).
- R138. On cold start, a launch tap becomes the initial URL. Native code buffers it until the router is ready, so the tap is never lost before the JS listener mounts.
- R139. A route may set `notification: { foreground, onAction }`. `foreground({ data, params })` returns how a notification arriving in the foreground is shown (for example `'none'` or `'banner'`), resolved against the currently focused match. `__root`'s `notification` option is the global default. `onAction` receives the chosen action and any text input.
- R140. `nitro-router/testing` adds `simulateNotificationTap`, including on cold start.
- R141. The devtools Linking panel can send a test push to the simulator or emulator.
- R142. A foreground push can render as a toast (R143, R146). Tapping that toast routes through the same pipeline as a notification tap.

**In-app toasts**

- R143. `toast({ title, description, icon, position, offset, width, maxWidth, style, duration, haptic, swipeToDismiss, action, to, params })` from `nitro-router/ui` shows a toast:
  - `icon` takes SF Symbols and Material icons like tab icons.
  - `position` is `'top' | 'bottom' | 'center'`.
  - `width` is `'fill' | 'fit'` or a number.
  - `style` takes `backgroundColor`, `textColor`, `actionColor`, `borderRadius`, `borderColor`, `shadow` and `blur` (`'regular' | 'prominent'`; system material on iOS, or glass where nitro-ui-glass is available).
  - `duration` is milliseconds or `'infinite'`.
  - `haptic` is `'success' | 'warning' | 'error'`.

  `toast.success`, `toast.error` and `toast.warning` are named variants.
- R144. `toast.custom(({ dismiss }) => <View>…</View>, { position, duration, to, params })` renders any Nitro UI React tree as a toast.
- R145. Toasts render above every navigator and survive navigation. Each toast's `to` and `params` are typed against the route tree, and tapping it navigates.
- R146. `__root` sets the app's toast defaults with `toast: ({ theme }) => ({ ...defaults, maxVisible, variants })`. It re-evaluates when the theme's colour scheme changes. A variant sets an icon, haptic, duration or style, or a custom `render` component used through `toast.variant(name, props)`.
- R147. Any route may set `toast` to override the defaults, and the nearest matched route's config merges over `__root`'s. Precedence, lowest to highest: built-in defaults, `__root` `toast`, the nearest route's `toast`, then the call's options. A variant merges over the base style before the call's options apply.
- R148. Variant names and each custom variant's props are inferred from `__root`'s config and registered through the generated route-tree footer, so `toast.variant('message', props)` is type-checked with no `declare module`.
- R149. `router.navigate({ to, toast })` shows the toast after the transition lands.
- R150. Toasts are announced by VoiceOver and TalkBack, respect reduced motion, and stack with at most `maxVisible` shown at once.

**Telemetry**

- R151. `__root` sets `telemetry: { adapters, consent, sampleRate }`. With no `telemetry` option, nothing is tracked and no telemetry code is in the bundle.
- R152. Nothing leaves the device until consent is true. `telemetry.setConsent(bool)` persists the choice in nitro-mmkv, and `consent` in `__root` supplies the initial value.
- R153. `telemetry.track(name, props)` records a custom event with the current route attached, and `telemetry.identify(id)` sets the user id.
- R154. Each leaf screen shown emits a screen view keyed by route id (for example `/notes/$id`), never the real path, so no ids or personal data are sent by default. A view carries its navigator, tab and slot, and the time on screen from native focus to blur. Layout routes emit no views.
- R155. A route may set `telemetry: { name, properties, track }`. `name` replaces the route id, `properties({ params, loaderData })` adds properties (the only way params are sent), and `track: false` opts the route out. `track` defaults to true.
- R156. Each navigation is a trace, in an OpenTelemetry-compatible shape. It has one span per phase: press to navigation start, `beforeLoad` and middleware, each loader, and the end of the native transition. Preload hit rate and pending-screen time are also recorded. `sampleRate.performance` samples traces.
- R157. Cold start is measured from native process start to the first screen drawn, with marks for the splash and the bundle load.
- R158. Errors are reported with the route attached: `errorComponent` catches, loader and `beforeLoad` failures, redirect loops, global JS errors and unhandled rejections. Every report carries the last 20 navigations as breadcrumbs.
- R159. An `app.json` entry `["nitro-router/plugin/telemetry", { "native": { "sentry": { "dsn": { "env": "SENTRY_DSN" } } } }]` configures native crash reporting. `nitro-router setup` adds sentry-cocoa and sentry-android and starts them natively at launch, before the bundle loads.
- R160. Release stack traces are symbolicated. The build emits source maps for the app's Hermes bytecode, and `nitro-router sourcemaps upload` uploads them with the dSYMs and Android native symbols of the Static-Hermes-compiled React and renderer for each release.
- R161. Events are queued in nitro-mmkv and sent in batches when the app goes to the background or the network returns, so offline events are not lost.
- R162. `nitro-router setup` adds the collected data types to `PrivacyInfo.xcprivacy` and prints an Android Data safety checklist. The devtools show a live stream of telemetry events.

**Background runtime and tasks**

- R163. On iOS, background launches (background tasks, silent pushes) run the JS bundle before any scene connects. The router mounts navigators only when a scene connects.
- R164. On Android, a process-scoped JS runtime host owned by the `Application` runs JS without an activity. `NitroActivity` attaches to that host instead of creating its own runtime. WorkManager workers and the FCM service reuse it, posting to the main thread.
- R165. In Debug builds, where JS comes from the dev server, a headless wake-up runs its task only when a dev runtime is alive, and otherwise skips it and logs why. Release builds always run it.
- R166. A file under the tasks directory (`tasksDirectory`, default `tasks` under `srcDirectory`, amended 2026-12-05 by R257) exporting `Task = defineTask({ schedule, run })` is discovered by the plugin. `schedule` takes `every`, `network` (`'any' | 'unmetered'`) and `charging`, and maps to iOS `BGAppRefreshTask` or `BGProcessingTask` and to a periodic WorkManager job. `run({ signal })` receives a signal that aborts at the OS deadline.
- R167. `nitro-router setup` writes `BGTaskSchedulerPermittedIdentifiers` and the background modes on iOS, and the WorkManager wiring on Android.
- R168. `finishInBackground(fn)` keeps work running after the app is backgrounded: iOS `beginBackgroundTask` (about 30 seconds) and Android expedited WorkManager.
- R169. `transfers.upload` and `transfers.download({ id, url, file, headers })` run fully natively through a background `URLSession` and WorkManager. Results reach `transfers.onComplete` at the next launch if the app was not running.
- R170. Silent and background pushes (`content-available` on iOS, data-only FCM on Android) run a JS handler headlessly, for example to trigger a database `pull()`.

**Offline behaviour**

- R171. `useNetwork()` in `nitro-router/state` returns `{ isConnected, type, isExpensive }` from native network monitoring (`NWPathMonitor`, `ConnectivityManager`). It drives TanStack Query's `onlineManager` automatically, as app state already drives `focusManager`.
- R172. Routes backed by the local database work offline by default. For network-only routes, a route may set `offline: 'cache' | 'block' | 'error'` and an `offlineComponent`, and `__root` sets the default. `'cache'` renders cached data, `'block'` shows the `offlineComponent` until the network returns, and `'error'` raises a typed offline error to the route's `errorComponent`.
- R173. For apps without the database layer, TanStack Query mutations made offline are persisted, paused and replayed in order with backoff when the network returns. This is the lighter option. `useSyncStatus()` returns `{ pending, failed, lastSyncedAt }`.

**Database**

- R174. `nitro-router/db`'s `turso()` opens Turso's embedded database inside Nitro UI's Hermes runtime. By default it is local-only (`{ path }`, no `url`). With `url` and `authToken` it adds Turso's `push()` and `pull()` to Turso Cloud, and `authToken` may be a function, so tokens can be per user.
- R175. Drizzle ORM 1.0 (release candidate) works against that database through its `drizzle-orm/tursodatabase` driver.
- R176. With `nitro-router/plugin/db`, the SQL migrations from `drizzle-kit generate` are bundled and run at startup while the splash shows, before the first loader.
- R177. TanStack DB's official SQLite persistence runs on Turso through a `SQLiteDriver` implementation.
- R178. `tursoCollectionOptions({ db, table, getKey })` defines a TanStack DB collection that reads and writes through Drizzle, and refreshes live queries after `pull()`.
- R179. `mmkvCollectionOptions({ id, schema })` defines a collection persisted in nitro-mmkv, for settings, drafts, the session and offline outboxes.
- R180. `__root` may set a sync policy: `sync: { db, pull: { onForeground, onReconnect, every }, push: { debounce } }`. Without it, the database makes no network requests at all. A `defineTask` and a silent push can also call `pull()`.
- R181. Sync state feeds the rest of the router: `useSyncStatus` reads Turso's push and pull state and the custom-API outbox (pending and failed), a failed push can raise `toast.error` through `__root`'s toast config, and sync durations and failures become telemetry spans.
- R183. A full app built on the database layer runs offline with no sync configured: every route reads and writes locally, and nothing waits for the network.
- R184. To sync with its own API, an app sends changes from TanStack DB collection `onInsert`, `onUpdate` and `onDelete` handlers. While offline, those changes are queued in an MMKV-backed outbox and replayed in order with backoff when the network returns.

**Examples**

- R182. `packages/examples/` holds five apps, each runnable on the iOS simulator and the Android emulator:
  - `notes-offline`: Turso, Drizzle and TanStack DB, local-only first, so the whole app works in airplane mode. An optional second step in the same example adds sync to Turso Cloud through a background pull and push-triggered sync.
  - `settings`: an MMKV collection for theme, locale and toast preferences, styled with Tailwind, with one screen also written in StyleX.
  - `chat`: a per-route notification `foreground`, an MMKV outbox, toasts when messages send, a notification reply action, and auth with `requireAuth`, return-after-login from a deep link, sign-out resetting the stacks, and a biometric lock toggle in its settings.
  - `todo-rest`: a TanStack query collection against plain REST, for apps without Turso, with a section showing a local collection whose outbox replays to the REST API.
  - `kitchen-sink`: navigators, slots, platform routes, native UI and devtools. This app also covers R43.

**Authentication**

- R185. `nitro-router/auth` provides three native pieces, none of which Nitro UI has:
  - `secureStore.get`, `set` and `delete`, backed by the iOS Keychain and the Android Keystore.
  - `openAuthSession(url, { callback })`, which opens iOS `ASWebAuthenticationSession` or Android Custom Tabs and resolves to the callback URL or `'cancel'`.
  - `pkce()`, which returns `{ verifier, challenge }`.
- R186. An `AuthAdapter<User>` implements `getSession()`, `signIn(opts?)`, `signOut()`, `getToken()` (refreshing when needed) and `onChange(cb)`. `createAuth(adapter)` wraps an adapter for the router.
- R187. `__root` takes the `auth` object and exposes its state through `beforeLoad`, so `context.auth.user` is typed from the adapter's `User`.
- R188. `requireAuth({ redirectTo })` is middleware for layouts. A signed-out navigation into a protected subtree redirects to `redirectTo` with the original target in `?redirect=…`, and after sign-in the app continues to that target. This applies to deep links and notification taps too.
- R189. Sign-in, sign-out and token expiry call `router.invalidate()`. The resulting redirect resets the stacks, so back cannot reach a protected screen after sign-out.
- R190. `auth.getToken()` serves loaders, the database's custom-API sync handlers and outbox, and background tasks, and refreshes the token when needed.
- R191. Telemetry calls `identify()` on sign-in and resets the identity on sign-out. The devtools show a session panel.
- R192. `nitro-router/auth/workos` signs in with WorkOS AuthKit using PKCE through `openAuthSession`, as a public client with no secret in the app.
- R193. `nitro-router/auth/better-auth` is a `better-auth/client` plugin modelled on `@better-auth/expo`, with `secureStore` and `openAuthSession` in place of Expo's secure store and web browser.
- R194. `nitro-router/auth/oidc` signs in with any OIDC provider using PKCE: Auth0, Cognito, Keycloak, Zitadel, Supabase OAuth, and Auth.js when its backend acts as an OIDC provider. Auth.js gets a docs page, not its own adapter.
- R195. The login callback URL (for example `myapp://auth/callback`) is consumed by `openAuthSession` and never becomes a screen. When Android delivers it to the activity instead, the router hands it to the pending login.
- R196. Session tokens are stored only in `secureStore`, never in plain app storage.

**Deep linking**

- R197. `setup` adds the associated-domains entitlement and Android `autoVerify` intent filters for the web domains in the plugin options, so universal links and App Links open the app.
- R198. `nitro-router links export` generates `apple-app-site-association` and `assetlinks.json` from the route tree.
- R199. A route may set `linking: false` to exclude itself from deep links, or `linking: { universal: true }` to accept web links. Web links reach only routes that opted in. Custom-scheme links reach every route not excluded.
- R200. `nitro-router links test <path>` opens a link on the simulator or emulator, and `nitro-router/testing` adds `simulateDeepLink`.

**Biometric unlock**

- R201. `secureStore.set(key, value, { requireBiometric: true })` stores the value behind biometrics: a Keychain item with `.biometryCurrentSet` access control (`.userPresence` when the device passcode is allowed) on iOS, and a Keystore key requiring user authentication with a BiometricPrompt `CryptoObject` on Android. `secureStore.get(key, { prompt })` shows Face ID or BiometricPrompt.
- R202. `biometrics.status()` returns `{ available, enrolled, type }`, where `type` is `'faceId' | 'touchId' | 'fingerprint' | 'face' | 'iris' | 'none'`. `biometrics.authenticate({ prompt, allowDeviceCredential })` resolves to `'success' | 'cancel' | 'lockout' | 'unavailable'`.
- R203. `createAuth(adapter, { biometric: { enabled, lockAfter, allowDeviceCredential, lockRoute } })` stores the session token behind biometrics when `enabled()` is true. On cold start the splash stays up until unlock succeeds, then the router resolves. A cancel shows `lockRoute` (a built-in lock screen by default) with a retry action, and no protected content is ever shown first.
- R204. After `lockAfter` in the background, returning to the foreground shows the lock screen. While locked, the OS app-switcher snapshot is obscured (a privacy overlay on iOS, `FLAG_SECURE` on Android), so protected content never appears in the switcher.
- R205. When biometric enrollment changes, the protected key is invalidated (`.biometryCurrentSet`, `setInvalidatedByBiometricEnrollment`). The adapter treats this as signed out, and the user goes through `requireAuth` to login. The app never crashes on it.
- R206. A route with `biometric: true` asks for biometrics on every entry, even while the app is unlocked. It runs as a middleware step, so deep links and notification taps into it ask too.
- R207. `setup` writes `NSFaceIDUsageDescription`, localized through the i18n plugin when it is configured. `nitro-router/testing` can mock `biometrics.authenticate` results, and the docs show the iOS Simulator's Face ID menu and the Android emulator's fingerprint controls.

**Styling**

- R208. A standalone styling package in this monorepo works in any Nitro UI app, with or without the router. nitro-router re-exports it as `nitro-router/style`, `nitro-router/plugin/tailwind` and `nitro-router/plugin/stylex`. All of it is free and open source.
- R209. CSS declarations map onto Nitro UI's two style props:
  - `layout`: `padding`, `margin`, `gap`, `flex`, `width`, `height` and `position`.
  - `style`: `background-color` (as `0xRRGGBBAA`), `linear-gradient` (as the native gradient), `border-radius` (as `cornerRadius`), `border-color`, `box-shadow` (as `boxShadow`), `opacity` and `transform`.
  - `Text` props: text properties.
- R210. CSS that Nitro UI cannot render (for example `grid` or `float`) produces a build warning naming the file and the declaration.
- R211. Static styles compile to hoisted constant `layout` and `style` objects with no runtime cost. Dynamic styles use a build-generated atomic lookup table and a small merger.
- R212. Variants and conditions behave the same in both front ends:
  - `ios:` and `android:` resolve at build time from the build's platform.
  - Dark mode follows the theme's `colorScheme`.
  - Breakpoints and orientation follow the window size, including iPad split view and multi-window.
  - `active`, `focus` and `disabled` follow press state from gesture recognizers and `TextInput` focus.
  - `group-*` reads a parent group context.
  - `motion-reduce` follows the accessibility setting.
  - Safe-area utilities use Nitro UI's safe areas.
- R213. Only components that use dynamic conditions subscribe to them. Components with only static styles never re-render for styling.
- R214. CSS transitions run as native `view.animate()` animations, so theme switches animate natively. `defineTheme` in `src/theme.ts` is the single source of tokens, exposed as Tailwind `@theme` tokens and as StyleX `defineVars` tokens. Per-platform system colours stay dynamic native colours.
- R215. An `app.json` entry `["nitro-router/plugin/tailwind", { "css": "src/global.css" }]` enables Tailwind v4 through Tailwind's own engine (`@tailwindcss/node` and the `@tailwindcss/oxide` scanner), so `@theme`, `@utility`, `@variant` and plugins behave as on the web. `css` resolves from `srcDirectory` (amended 2026-12-05 by R257).
- R216. `className` works on every Nitro UI component and on `nitro-router/ui`. Custom variants `ios:`, `android:` and `landscape:`, and safe-area utilities such as `pt-safe` and `pb-safe-or-4`, are provided. `cn()` is exported, and cva and tailwind-variants work.
- R217. An `app.json` entry `nitro-router/plugin/stylex` runs StyleX's official compiler inside the Rolldown plugin and feeds its atomic CSS into the same core.
- R218. `stylex.props()` from `nitro-router/style` returns Nitro UI `layout` and `style` props, or class names resolved through the lookup table. `@media (prefers-color-scheme)`, `@media (min-width)`, `:active` and `:focus` map onto the shared conditions, and `stylex.defineVars` and `createTheme` map onto `defineTheme` tokens.
- R219. StyleX features with no native equivalent (pseudo-elements, `:hover` and the like) produce build warnings, and the docs list them.
- R220. `nitro-router/ui` components accept `className` and StyleX props, and ship default styles built on the same core.
- R221. The devtools show the resolved `layout` and `style` for a selected element.
- R222. The `settings` example is styled with Tailwind, and one of its screens also has a StyleX version.

**Permissions**

- R223. `["nitro-router/plugin/permissions", { camera, photos, location: { whenInUse, always }, ... }]` declares permissions with their usage strings. `setup` writes them to Info.plist and the Android manifest, localized through the i18n plugin when it is configured.
- R224. `permissions.check(name)` and `permissions.request(name)` resolve to `'granted' | 'denied' | 'blocked' | 'limited' | 'undetermined'`, and `usePermission(name)` returns `{ status, request }`.
- R225. A route with `permissions: [...]` checks them in a middleware step before its loaders. When one is missing, its `permissionComponent({ permission, status, request, openSettings })` renders, explaining first and then triggering the system prompt, because iOS asks only once.
- R226. A permission blocked at the OS level offers `openSettings()` instead of a prompt.

**In-app purchases**

- R227. `__root` declares `purchases: { products, entitlements, verify? }`. Products are typed as `subscription`, `nonConsumable` or `consumable`, and entitlements map names to products.
- R228. `useProducts(ids)` returns localized store products. `purchases.buy(id)` resolves to `'purchased' | 'pending' | 'cancelled'`. `purchases.restore()` and `purchases.manageSubscriptions()` exist, and `useEntitlements()` returns the active entitlements.
- R229. Without `verify`, purchases are verified on device (StoreKit 2 JWS on iOS, Play Billing on Android). With `verify`, the receipt goes to the app's own backend.
- R230. Renewals, refunds and revocations arrive through native transaction listeners while the app runs and on foreground, and update entitlements.
- R231. `requireEntitlement(name, { redirectTo, presentation })` is middleware. After a purchase on the paywall, the paywall dismisses and the app continues to the original target.
- R232. Purchases are recorded in telemetry automatically. A purchases adapter interface exists, with no external adapter in the alpha.

**Feature flags and experiments**

- R233. `__root` sets `flags: { adapter, cache: 'mmkv', refresh: 'onForeground' }`, with a PostHog adapter, a GrowthBook adapter and a `custom({ fetch })` adapter. Flag names are typed from the flags entry (`flagsEntry`, default `flags.ts` or `flags.tsx` under `srcDirectory`, amended 2026-12-05 by R257).
- R234. A route with `flag: name` resolves as not found while the flag is off, including through deep links.
- R235. A route with `variant: { experiment, components }` renders the component for the user's variant. `useFlag(name)` and `useExperiment(name)` read flags, and exposure is sent through telemetry automatically.
- R236. Cached flag values are read before the first loader on cold start, so the first screen never flashes the wrong variant.

**Sensitive screens**

- R237. A route with `secure: true`, or `{ screenshots: false, switcher: 'blur' }`, blocks screenshots and screen recording of that screen (`FLAG_SECURE` on Android, the secure text-layer technique on iOS) and hides it in the app switcher.
- R238. `useScreenCapture(cb)` reports screenshots and recordings of non-secure screens on iOS.

**Sheet detents**

- R239. `presentation: 'sheet'` routes take `sheet: { detents, initialDetent, grabber, cornerRadius, dismissible, backgroundInteraction }`, with detents `'medium'`, `'large'` or a fraction. iOS uses `UISheetPresentationController`, and Android a Material bottom sheet with matching heights.
- R240. `useSheet()` returns `{ detent, setDetent }`. The detent can be a validated search param, so a deep link opens the sheet at that detent. A non-dismissible sheet blocks swipe-down, and a dismissible one runs `onBeforeRemove` first.

**Search indexing**

- R241. A route with `index: ({ loaderData }) => ({ title, description, keywords, thumbnail, expires })` adds the visited page to the system search index: CoreSpotlight on iOS and AppSearch on Android. Visited pages are indexed by default, and `index: false` opts a route out.
- R242. `spotlight.index({ to, params, title })` and `spotlight.remove({ to, params })` manage entries directly, with typed `to` and `params`.
- R243. Opening a search result goes through `openUrl`, so auth, biometrics and middleware apply.

**Header search**

- R244. A screen option `headerSearch: { placeholder, param, hideWhenScrolling, scopes, autoFocus }` shows a native search bar: `UISearchController` with a scope bar on iOS, and a Material 3 search bar with filter chips on Android. `placeholder` may be a function of `{ t }`.
- R245. The search text is bound both ways, debounced, to the typed search param named by `param`, so a deep link opens with the query filled in.

**Sharing**

- R246. `share({ to, params, title, message })` shares the route's universal link, and `share({ url, files, excludedActivities })` shares URLs and files. Both resolve to `{ completed, activity }`.

**Forms and keyboard**

- R247. `useRouteForm({ defaultValues, validators, onSubmit, preventLeave })` from `nitro-router/form` is TanStack Form bound to the route. With `preventLeave`, unsaved changes ask for confirmation on back swipe, back button and sheet dismissal, through a localized dialog the app can override.
- R248. A route option `keyboard: { dismissOnNavigate, dismissOnScroll, avoid }` dismisses the keyboard on navigation and on scroll (`'interactive'` included), and `avoid: 'inset'` adds the keyboard inset to the screen's bottom padding. It builds on Nitro UI's `useKeyboardInset()` and `Keyboard.dismiss()`.
- R249. `returnKeyType="next"` on a form field moves focus to the next field.

**Accessibility**

- R250. On every navigation, VoiceOver and TalkBack focus moves to the new screen and announce its title. A route option `a11y: { announce, focus, maxFontScale }` customizes the announcement, where focus lands (`'header' | 'firstElement' | 'none'`) and the largest font scale.
- R251. `useAccessibility()` returns `{ screenReader, reduceMotion, boldText, fontScale }`. With reduced motion on, push and sheet animations become fades.
- R252. The devtools accessibility panel flags missing labels and tap targets under 44 points.

**Device helpers**

- R253. `haptics.impact`, `haptics.notify` and `haptics.selection` play system haptics.
- R254. `clipboard.set`, `clipboard.get` and `useClipboard()` read and write the clipboard.
- R255. `review.request()` asks for an in-app review (`SKStoreReviewController`, Play In-App Review).
- R256. `imagePicker.pick({ media, limit, quality })` uses the system photo picker (PHPicker, Android Photo Picker), which needs no permission. Each device helper is its own small Nitro module, and only imported ones are bundled.

**Native integration**

- R71. The `nitro-router` package ships a Nitro module (incoming URLs, splash overlay) autolinked by `nitro-ui prepare` through its `nitro.json`, plus native base classes: `NitroRouterActivity` (extends `NitroActivity`; launch intent and `onNewIntent`) and `NitroRouterSceneDelegate` (extends `NitroUISceneDelegate`; connection-option URLs and user activities, `openURLContexts`, `continue userActivity`). Both call `super` everywhere, and an app adopts them with a one-line change each.
- R72. `bunx nitro-router setup` writes, from the plugin options, the two base-class changes, the `linking` entries (iOS URL schemes in Info.plist and associated domains in entitlements, Android intent filters with `autoVerify` app links) and the splash resources. `bunx nitro-router doctor` reports drift between the plugin options and those native files.
- R73. nitro-router configures only its own native settings (`linking`, `splash`). Permissions, usage strings, background modes and icons stay in the app's own native files.

**Examples**

- R43. At least one example app runs on both the iOS simulator and the Android emulator and exercises tabs with nested stacks, a modal, a slot, a platform-specific route, a protected area with middleware, a deep link, and loader-backed screens.

**Exclusions as rules**

- R44. The package has no web target: no DOM rendering, SSR, `head` handling, scroll restoration or browser history.
- R45. The package provides no server functions or RPC.

### Key Flows

- F1. Push with a loader
  - **Trigger:** A2 taps a `Link` to `/notes/42`.
  - **Steps:** Press-in starts preload (R26). On release, global then route middleware and `beforeLoad` run (R32). If the loader resolves within `pendingMs`, the screen is pushed with data; otherwise it is pushed showing `pendingComponent` (R24). Options from `screen` apply, then any `useScreenOptions` (R17).
  - **Outcome:** Detail screen on top; list screen blurred but mounted (R18).
  - **Covered by:** R10, R24, R26, R18
- F2. Swipe back
  - **Trigger:** A3 reports a back gesture on `/notes/42`.
  - **Steps:** `onBeforeRemove` runs and may cancel (R21). If not cancelled, router location becomes `/notes`, the detail match leaves, the list regains focus.
  - **Outcome:** Router state and the native stack agree (R9).
  - **Covered by:** R9, R21, R18, R28
- F3. Cold-start deep link while logged out
  - **Trigger:** A3 launches the app with `myapp://notes/42`.
  - **Steps:** The static launch layer and any intro stay up (R40). The URL passes through rewrites (R38). `_authed` middleware throws `redirect({ to: '/login' })` (R34). The stack is reset to `/login?from=…` (R35).
  - **Outcome:** Login is the first screen shown; no protected screen ever renders.
  - **Covered by:** R37, R38, R40, R34, R35
- F4. Logout
  - **Trigger:** A2 logs out from a settings tab.
  - **Steps:** The app calls `router.invalidate()`. Middleware re-runs and redirects to `/login`, resetting stacks and tabs (R35).
  - **Outcome:** Back gesture from login cannot reach any protected screen.
  - **Covered by:** R32, R35
- F5. Navigate inside a slot
  - **Trigger:** A2 taps a `Link` with `slot: 'player'` to `/queue` while the main area shows `/notes/42`.
  - **Steps:** Only the player slot's middleware and loaders run (R61, R63). The queue screen is pushed in the player slot's stack.
  - **Outcome:** The main area still shows `/notes/42`, and back in the player slot returns to its previous screen.
  - **Covered by:** R60, R61, R63, R64

- F6. Change language
  - **Trigger:** A2 picks Spanish in the app's settings screen, or in the OS per-app language setting.
  - **Steps:** `setLocale('es')` loads the Spanish catalog and writes the OS per-app language (R123). The translation provider re-renders, and the tab and screen option functions re-run (R122).
  - **Outcome:** Every visible header, tab title and screen re-renders in Spanish, with no reload and no lost navigation.
  - **Covered by:** R121, R122, R123

- F7. Notification tap on a killed app while logged out
  - **Trigger:** A2 taps a "New message" notification whose `url` is `myapp://chats/7` while the app is not running.
  - **Steps:** Native code buffers the launch tap until the router is ready (R138). The splash stays up while `openUrl` runs `_authed` middleware, which redirects to `/login` (R137, R34).
  - **Outcome:** Login is the first screen. After signing in, the app can continue to `/chats/7`, and no protected screen showed before login.
  - **Covered by:** R137, R138, R34, R40

- F8. Crash before the bundle loads
  - **Trigger:** A native crash happens while the app launches, before the JS bundle has loaded.
  - **Steps:** The native Sentry SDK, started at launch by nitro-router's setup (R159), records the crash. The next launch uploads it with the release's uploaded symbols (R160).
  - **Outcome:** The crash appears in Sentry with a symbolicated native stack trace, although no JS ran.
  - **Covered by:** R159, R160

- F9. Edit offline, sync later in the background (Turso Cloud sync configured)
  - **Trigger:** A2 edits a note in `notes-offline`, with its optional Turso sync turned on, in airplane mode, then backgrounds the app.
  - **Steps:** The edit lands in the local Turso database, and the live query updates at once (R178). With no network, `useSyncStatus` reports one pending change (R181). Later, the OS runs the `sync` task with the network back (R166). It calls `push()` then `pull()`, and its signal aborts if the OS deadline arrives first.
  - **Outcome:** When the app next opens, the edit is on the server and `lastSyncedAt` is recent, without the user doing anything.
  - **Covered by:** R166, R174, R178, R180, R181

- F10. Deep link to a protected screen while signed out
  - **Trigger:** A2 opens `myapp://chats/7` in the `chat` example while signed out.
  - **Steps:** `openUrl` runs `requireAuth`, which redirects to `/login?redirect=/chats/7` (R188). The user signs in through `openAuthSession`, whose callback never shows as a screen (R185, R195). Sign-in invalidates the router (R189), and the app continues to `/chats/7`.
  - **Outcome:** The user lands on `/chats/7` with the chat list beneath it, and never saw a protected screen while signed out.
  - **Covered by:** R185, R188, R189, R195

### Acceptance Examples

- AE1. **Covers R14, R17.** Given a layout sets `headerTintColor: 'orange'` and a route's `screen` sets `title: 'Note'`, when the component calls `useScreenOptions` with `headerRight` bound to a counter, then the header shows the orange tint, the title "Note" and a button that increments the counter, from the first visible frame.
- AE2. **Covers R15.** Given `/_tabs/notes` is a stack layout, when a child route sets `tabBarBadge` in `screen`, then type-checking fails; when the `/_tabs/notes` route itself sets `tab: { badge }`, it type-checks.
- AE3. **Covers R18, R19.** Given `/notes` is shown, when `/notes/42` is pushed, then `/notes` gets `onBlur` but not `onLeave`; when the user pops back, `/notes` gets `onFocus` and `/notes/42` gets `onBlur` then `onLeave`.
- AE4. **Covers R7, R18.** Given the Notes tab shows `/notes/42`, when the user switches to Settings and back, then Notes still shows `/notes/42` with its back button, and focus events fire for both tabs.
- AE5. **Covers R24.** Given a route with default pending settings and `pendingMs` 300, when its loader resolves in 100 ms, then the screen is pushed once with data and `pendingComponent` never shows; when it takes 2 s, then the screen is pushed at about 300 ms showing `pendingComponent`.
- AE6. **Covers R33.** Given `authMiddleware` adds `user: User` to context on `/_authed`, when `/_authed/notes/$id`'s loader reads `context.user.id`, then it type-checks without a null check.
- AE7. **Covers R36.** Given a "log in to continue" action throws `redirect({ to: '/login', presentation: 'modal' })`, then login is presented as a modal and dismissing it returns to the unchanged stack.
- AE8. **Covers R39.** Given the app is running on the Settings tab, when it receives `myapp://notes/42`, then the Notes tab becomes active with `/notes` beneath `/notes/42`, and back returns to `/notes`.
- AE9. **Covers R53, R57.** Given `settings/haptics.ios.tsx` exists with no Android or shared file and `platformRoutes` is unset, when the Android app opens `/settings/haptics` through a typed `Link`, then it type-checks and Android shows the not-found screen. With `platformRoutes: 'error'`, the dev server fails naming `settings/haptics.ios.tsx`.
- AE10. **Covers R55.** Given `notes.$id.ios.tsx` parses `id` as a number and `notes.$id.android.tsx` keeps it a string, then type-checking fails.
- AE11. **Covers R61, R62.** Given a layout with `@player` and `default.tsx` in it, when the app cold-starts at `/notes/42`, then the player slot shows `default.tsx`. After the user navigates the player to `/queue` and then the main area to `/settings`, the player still shows `/queue`.
- AE12. **Covers R118, R125.** Given messages written through `useT()` and through `{ t }` in `screen`, `tab` and `screenOptions` functions, when a production bundle is built, then every one is in the extracted catalog and appears in the bundle only as `t.id("<id>")`.
- AE13. **Covers R121, R122.** Given the app shows a Notes stack in English with a tab titled "Notes", when the user calls `setLocale('es')`, then the header and tab retitle to the Spanish catalog's text, screens using `useT()` re-render in Spanish, the stack stays where it was, and the app does not reload.
- AE14. **Covers R127–R129.** Given `tokens: { spacing: { md: 12 } }` and `colors.primary: { ios: 'systemBlue', android: 'primary' }`, when a screen reads `useTheme().tokens.spacing.md`, then it type-checks with no `declare module`, and each platform's header tint uses its own system colour.
- AE15. **Covers R139.** Given `/chats/$id` sets `foreground: ({ data, params }) => data.chatId === params.id ? 'none' : 'banner'`, when a push for chat 7 arrives while `/chats/7` is focused, then nothing is shown; when it arrives while `/chats/8` is focused, then a banner shows.
- AE16. **Covers R136, R137.** Given a notification scheduled with `{ to: '/notes/$id', params: { id: '42' }, trigger: { seconds: 5 } }` and the app in the background, when the user taps it, then the Notes tab opens with `/notes` beneath `/notes/42`. Scheduling it without `params` fails type-checking.
- AE17. **Covers R145, R149.** Given `router.navigate({ to: '/notes', toast: { title: 'Note deleted', action: { label: 'Undo', onPress } } })`, when the pop transition finishes, then the toast shows and stays visible while the user switches tabs, and tapping Undo calls `onPress`.
- AE18. **Covers R146–R148.** Given `__root` sets `toast: ({ theme }) => ({ position: 'top', variants: { message: { render: MessageToast } } })` and `/chats/$id` sets `toast: { position: 'bottom' }`, when `toast.success('Saved')` is called on `/chats/7`, then it shows at the bottom with the success variant's icon and haptic; `toast.variant('message', { from: 'Ana' })` type-checks against `MessageToast`'s props, and an unknown variant name fails.
- AE19. **Covers R154, R155.** Given `/notes/$id` sets no `telemetry` option, when the user opens note 42 from the Notes tab, then one screen view is recorded for `/notes/$id` (not `/notes/42`) with navigator `stack` and tab `notes`, the `_tabs` layout records none, and the view's duration ends when the screen blurs.
- AE20. **Covers R152, R161.** Given consent is false, when the user navigates and an error occurs, then nothing is sent. When `setConsent(true)` is called while offline, the queued events are sent in a batch once the network returns.
- AE21. **Covers R156, R158.** Given a loader that throws on `/notes/$id`, when the user opens it, then the error report names the route, carries the last 20 navigations as breadcrumbs, and links to that navigation's trace with its `beforeLoad` and loader spans.
- AE22. **Covers R172.** Given `__root` sets `offline: 'cache'` and `/feed` sets `offline: 'block'` with an `offlineComponent`, when the device goes offline, then `/feed` shows its `offlineComponent` and `/notes` keeps rendering cached data. When the network returns, `/feed` reloads.
- AE23. **Covers R163, R164, R170.** Given the app is not running, when a silent push arrives, then its JS handler runs and calls `pull()` on both platforms, with no activity or scene and no visible UI.
- AE24. **Covers R176.** Given a new Drizzle migration in the bundle, when the app cold-starts, then the migration runs while the splash shows, and the first route's loader sees the migrated schema.
- AE25. **Covers R183, R180.** Given `notes-offline` with no `sync` in `__root` and no `url`, when the device stays in airplane mode, then every route opens, notes can be created, edited and deleted, and the app makes no network requests.
- AE26. **Covers R189.** Given a signed-in user deep in the Chats tab, when they sign out from Settings, then the app shows `/login`, every stack is reset, and back from login reaches no protected screen.
- AE27. **Covers R198, R199.** Given `/notes/$id` sets `linking: { universal: true }` and `/settings/billing` sets `linking: false`, when `nitro-router links export` runs, then `apple-app-site-association` and `assetlinks.json` include `/notes/*` and exclude `/settings/billing`. `myapp://settings/billing` opens nothing, and `https://example.com/settings/billing` is not claimed by the app.
- AE29. **Covers R203.** Given biometric lock enabled and a signed-in session, when the app cold-starts and the user cancels Face ID, then the splash fades to the lock screen with a retry action, and no protected screen rendered. Retrying with a match resolves the router to the last route.
- AE30. **Covers R204, R205.** Given `lockAfter: '5m'`, when the app returns from 6 minutes in the background, then the lock screen shows, and the app switcher showed an obscured snapshot. After a new fingerprint is enrolled, opening the app goes to login instead of crashing.
- AE31. **Covers R206.** Given `/settings/payments` sets `biometric: true`, when the user opens it from Settings or through `myapp://settings/payments`, then a biometric prompt shows each time. A cancel leaves the user where they were, or on the home route for a deep link.
- AE32. **Covers R209, R211, R212.** Given `<View className="p-4 rounded-card bg-card dark:bg-zinc-900 active:scale-95 transition-transform">`, when the app is built, then the static part is a hoisted constant (`layout: { padding: 16 }`, `style: { cornerRadius, background }`), switching to dark mode animates the background natively, and pressing the view scales it to 0.95. A sibling view with only static classes does not re-render on either change.
- AE33. **Covers R212, R215.** Given `className="text-lg font-semibold ios:font-medium"`, when the app is built for Android, then the `ios:` class is absent from the bundle and the text is semibold. On iOS it is medium.
- AE34. **Covers R217, R218, R219.** Given a StyleX `card` style with a dark-mode media query and an `:active` transform, when it is spread with `stylex.props(s.card)` on a `View`, then it behaves like the Tailwind example in AE32. A `::before` rule in the same file produces a build warning naming it.
- AE35. **Covers R210.** Given `className="grid grid-cols-2"`, when the app is built, then the build warns that `grid` is not supported by Nitro UI, naming the file.
- AE36. **Covers R225.** Given `/notes/scan` declares `permissions: ['camera']` and camera access is undetermined, when the user opens it, then its `permissionComponent` explains first, its `request` shows the system prompt, and granting continues to the scanner without reloading other screens.
- AE37. **Covers R231.** Given `/_app/export` requires the `pro` entitlement with a modal paywall, when a free user opens it and buys `pro_yearly`, then the paywall dismisses and the app lands on `/export`. `useEntitlements().pro` is true after a relaunch.
- AE38. **Covers R234, R236.** Given `new-editor` is off, when `myapp://editor-v2` opens, then the not-found screen shows. After the flag turns on and is cached, a cold start opens the new editor with no flash of the old one.
- AE39. **Covers R240, R245.** Given a sheet route with `detent` as a search param and a list with `headerSearch: { param: 'q' }`, when `myapp://notes?q=milk` and `myapp://notes/filters?detent=large` open, then the search bar shows "milk" with filtered results, and the sheet opens at the large detent.
- AE40. **Covers R247.** Given a form with `preventLeave` and unsaved changes, when the user swipes back, then a confirmation dialog shows. Discarding leaves, and keeping editing cancels the swipe.
- AE41. **Covers R250, R251.** Given VoiceOver is on, when a new screen is pushed, then focus moves to its header and its title is announced. With reduced motion on, the push is a fade.
- AE28. **Covers R187, R190.** Given a WorkOS adapter whose `User` has `orgId`, when a loader under `requireAuth` reads `context.auth.user.orgId`, then it type-checks with no null check, and its fetch carries a token from `auth.getToken()` that is refreshed when expired.

### Success Criteria

- The example in R43 runs F1–F5 on the iOS simulator and the Android emulator with router location and native stack in agreement after every step.
- A developer familiar with TanStack Router or TanStack Start can write `router.tsx`, `__root.tsx` and a route file without reading native-specific docs beyond navigators, slots and screen options.
- `ce-work` can execute this plan without inventing behaviour for navigation sync, options precedence, middleware semantics, slots or deep links.

### Scope Boundaries

**Deferred for later**

- Devtools (a panel served by the dev server instead of DOM devtools).
- Code-based route trees as a documented, typed path; they work through router-core but lose navigator typing (R15).
- Shared element transitions driven from route options.
- Automatic code splitting per route.
- Serving the app entry as a virtual module from the plugin instead of the one-line `src/index.tsx` (R52); unverified against Nitro UI's entry resolution.
- Lottie and Rive splash intros.
- A `nitro-router widget add` scaffold, and ActivityKit push-token remote updates for Live Activities.
- An upstream Nitro UI runtime bundle-source hook, the prerequisite for any future OTA product. It sits on the upstream proposals list with custom items for Nitro UI's dev menu, the #932 and #933 fixes, incoming-URL events in `Linking`, and the status bar and orientation screen-controller changes.
- An iOS Notification Service Extension for rich media, which is a separate app target.
- Receiving shares (a `shareTarget` route option through an iOS Share Extension and Android `ACTION_SEND`), external purchase adapters such as RevenueCat, a force-update gate (`requireVersion`), App Clips and Instant Apps (`clip: true` routes), scaffolding (`create-nitro-router`, `g route`, llms.txt and agent skills), codemods from Expo Router and React Navigation, and route-aware end-to-end flows with a Maestro bridge. These are deferred past the alpha.
- A Clerk adapter. Clerk's mobile SDK depends on Expo and `clerk-js` expects a browser.
- Deferred deep links that survive an app install, which belong to attribution vendors.
- Compatibility with NativeWind or Uniwind APIs, and any paid tier.
- A push relay service; backends talk to APNs and FCM directly.
- An in-app inbox or notification centre, which stays app code.
- A Firebase adapter (Crashlytics or Analytics) and an OpenTelemetry exporter adapter. The span shape stays OpenTelemetry-compatible, so either can be added later.
- Right-to-left layouts. Nitro UI has no layout-direction support, and a direction change likely needs a restart.
- Proposing built-in `.env` loading for Nitro UI's bundler upstream. If it lands, the env plugin keeps only prefix filtering and typed validation. This is non-blocking.
- Proposing incoming-URL events for Nitro UI's own `Linking` module upstream, which would make nitro-router's native base classes unnecessary. This is non-blocking.

**Outside this product's identity**

- Web, SSR and any DOM rendering (R44).
- Server functions and RPC (R45).
- Generating native projects; Nitro UI commits `ios/` and `android/`.
- An Expo Router compatibility layer.
- Intercepting routes (`(.)x`); native `presentation: 'modal'` covers their main use.
- Localized URL paths. Deep links stay stable across languages.
- `t` and the theme in router context, and therefore in `beforeLoad`, loaders, middleware or `useRouteContext()` (R121, R130).
- Native SDK keys through xcconfig, Gradle `manifestPlaceholders` or `buildConfigField`, and env values that can be switched at runtime; env support covers only public JS values (R77).
- OTA updates. Release builds compile React and the renderer to native code with Static Hermes, and only app components load from a Hermes bytecode asset through a private, fixed-asset entry. OTA would need an upstream bundle-source hook, runtime-version fingerprinting, signing, channels, rollback and a server, which makes it a separate product. Deep-link schemes and domains, the static splash, and `setup`-written native config always need a store release.
- General platform gaps that are not router concerns: push notifications, a permissions API, secure storage, crash reporting, haptics, camera and in-app purchases.
- Expo UI's hosting plumbing (`Host`, `RNHostView`, `Group`, `ArrangementView`, `useNativeState`, modifiers) and the widget-only `AccessoryWidgetBackground`; nitro-router's components need none of it.
- An Expo-style native config system for permissions, usage strings, background modes or icons (R73). That could become a separate future package, such as `packages/native-config`, or an upstream proposal.

**Considered and not built**

- A settle timer that delays router-driven native changes to dodge overlapping iOS transitions. The #932 patch removes the cause, and a timer would hide upstream regressions. Reconsider if the patched harness still shows spurious pops.
- A nitro-router copy or fork of the native stack host. Excluded by the patch-and-upstream Key Decision.

#### Deferred to Follow-Up Work

- Upstream events for R20 (`onTransitionStart`/`onTransitionEnd`) and R22 (`onTabPress`/`onTabLongPress`). nitro-ui-navigation 0.3.0 emits none of them. See Open Questions.

### Dependencies / Assumptions

- Nitro UI's bundler loads Rolldown plugins from `app.json` `bundler.plugins`. Each module default-exports `(ctx: { root, platform, mode }, options) => RolldownPlugin`, and a change to the plugin list needs a dev-server restart. This landed upstream in margelo/nitro-ui PR #927 (merged 2026-12-02, commit 3ce93c5c) after the 0.3.0 release, so published 0.3.0 silently drops the `bundler` key. Until a Nitro UI release contains it, the workspace backports #927 as `bun patch` patches of `nitro-ui-bundler`, `nitro-ui-cli` and `nitro-ui-harness` (KTD11). Nitro UI's dev server has no hook for extra HTTP routes, even on `main`.
- nitro-ui-navigation 0.3.0 provides the native stack, tab and split hosts on `@react-navigation/core` 7.24.0 and `@react-navigation/routers` 7.6.5. It does not export `createNavigationContainerRef`, `StackActions` or `usePreventRemove` (open PR #934).
- Upstream #932 (iOS reset or quick push-pop-push loses routes) blocks R35 and R39. Upstream #933 (native back ignores `usePreventRemove`) blocks R21. Related #955 (replacing every screen leaves the old one) is fixed by the same coalescing change as #932, and open PR #970 fixes the reset half of #932 and all of #955.
- nitro-ui-navigation 0.3.0 has no native transition, tab-press or tab-long-press events, which R20 and R22 need.
- `@tanstack/router-generator` hardcodes `@tanstack/<target>-router` as its import module (open RFC TanStack/router discussion #7957). The plugin rewrites it (KTD5).
- Nitro UI's Hermes runtime lacks `Symbol.species`, `Symbol.unscopables`, `self` and `Response`, and router-core's serializer and redirect check need them (verified in U3). nitro-router polyfills them in `polyfills.ts`, which must load before router-core. `URL`, `URLSearchParams`, `Headers`, `AbortController` and `queueMicrotask` exist.
- `nitro-router/plugin` forces router-core's client `isServer` build, even under `node` resolve conditions (verified in U5). Vitest under Node also needs the test alias in `apps/router/vite.config.ts`.
- Hermes lacks `EventTarget` and `CustomEvent`, and Nitro UI has no global `WebSocket`. Devtools therefore use nitro-router's own bridge over `nitro-networking`'s WebSocket, which needs `nitro-ui prepare` and a native rebuild (verified in U29).
- Nitro UI's splash API is `Window.showSplashScreen(resourceName)` and `hideSplashScreen()`, with no timer or fade. iOS overlays the bundled `launch_screen` storyboard, and Android holds the AndroidX `Theme.SplashScreen` starting window. OS launch screens are static, so a video can only play in nitro-router's overlay after launch.
- `MainActivity` extends `NitroActivity` and `SceneDelegate` extends `NitroUISceneDelegate`. Both base classes are `open`, and neither handles incoming URLs. `nitro-ui prepare` autolinks dependencies whose `nitro.json` declares `"environment": "bare"`.
- Nitro UI's bundler (`packages/bundler/src/buildOptions.ts`) calls Rolldown directly and defines only `__DEV__` and `process.env.NODE_ENV`. Vite's env handling never runs.
- Nitro UI has no notification APIs (its only match is the dev menu's error notification). Its React Native migration guide (`nitro-ui-cli/skills/nitro-ui-migrate-react-native/references/native-ui.md:15`) says to test cold links and notification taps before the JS listener mounts. FCM needs the app's `google-services.json` and the google-services Gradle plugin, and APNs needs the push entitlement.
- Telemetry needs nitro-mmkv for consent and the offline queue, sentry-cocoa and sentry-android for native crashes, and `@sentry/core` linked to the native SDK (`@sentry/react-native` needs React Native). Release symbolication needs the bundler to emit source maps for Hermes bytecode, and symbols for the Static-Hermes-compiled React and renderer.
- iOS: `NitroUIAppDelegate.application(_:didFinishLaunchingWithOptions:)` calls `runJavaScript()` before any scene connects (`packages/nitro-ui-runtime/Sources/NitroUIRuntime/NitroUIAppDelegate.swift`), and scenes mount later through `RegisterRootCallback.onSceneCreated`. Android: `NitroActivity.startBundled()` is private and builds `JSRuntime(context)`, so there is no JS without an activity, while `JSRuntime` itself is public and confined to the main Looper (`.../runtime/JSRuntime.kt`). This corrects the earlier assessment that Nitro UI has no headless runtime.
- Nitro UI has no network-state API. nitro-networking provides only `fetch` and `WebSocket`, and nitro-mmkv lives in the nitro-ui repository.
- Turso: `@tursodatabase/sync-react-native` 0.8.4 is C++ JSI host objects (`cpp/Turso*HostObject.{h,cpp}`) plus a prebuilt `turso-sync-sdk-kit.xcframework` and Android `.so` files. Its only React Native parts are `NativeModules.Turso.install()` (`src/index.ts:50`) and `setFileSystemImpl` (`src/internal/ioProcessor`). Its push and pull conflict and merge semantics are to be confirmed in U54. A self-hosted Turso sync server speaks the same API, which the docs (U17) mention without an example server.
- Drizzle ORM 1.0.0-rc.6 (`rc` dist-tag) exports `drizzle-orm/tursodatabase`. The stable 0.45.4 has no Turso Database driver.
- TanStack DB 1.0.0-rc.1.7: `@tanstack/db-sqlite-persistence-core` defines the `SQLiteDriver` interface (`exec`, `query`, `run`, `transaction`; `persisted.ts:669`). `@tanstack/react-native-db-sqlite-persistence` shows the same wrapping over op-sqlite. Whether `localStorageCollectionOptions` accepts a custom `storage` is to be confirmed in U56.
- Nitro UI has no secure storage, no in-app auth browser session and no PKCE helper (`Linking` has only `openURL`). WorkOS AuthKit's support for PKCE as a public native client with no client secret is to be confirmed in U64. `@better-auth/expo` is the model for the Better Auth plugin.
- Nitro UI splits styling into `layout` (size, spacing, position) and `style` (paint: `background` as `0xRRGGBBAA` or a gradient, `cornerRadius`, `borderColor`, a `boxShadow` array), per its `docs/content/docs/components/view/index.mdx` and `docs/content/docs/layout.mdx`. The styling core uses lightningcss to parse CSS, Tailwind v4's `@tailwindcss/node` and `@tailwindcss/oxide`, and StyleX's official compiler. How StyleX's compiler output can be consumed outside a CSS file is to be confirmed in U69.
- Nitro UI has no permissions, purchases, search indexing, sharing, haptics, clipboard, review or photo-picker APIs. It does have keyboard APIs: `useKeyboardInset()` and `Keyboard.dismiss()` (`docs/content/docs/keyboard/`). These features use StoreKit 2 and Play Billing, CoreSpotlight and AppSearch, `UISheetPresentationController` and Material bottom sheets, `UISearchController` and Material 3 search, and TanStack Form.
- Custom fonts are build-time: Nitro UI packages imported `.ttf`/`.otf` files into the iOS asset catalog and Android font resources, and `Fonts.registerFont` only serves runtime-sent fonts. The splash therefore never waits on font loading.
- The unscoped npm name `nitro-router` is available; unverified.

### Outstanding Questions

**Resolve Before Planning**

- None.

**Deferred to Implementation**

- Whether R20 and R22 get upstream nitro-ui-navigation events this alpha, patched and sent upstream like #932 and #933, or stay unsupported. Until decided, their options are typed and documented as not yet firing.
- Whether to copy accord's i18n core into nitro-router, or extract a shared package that both rosa and nitro-router use.
- Whether to rename the package before the first public alpha. With env, splash, activity, devtools and UI it is effectively a framework, not only a router. This is non-blocking.
- Whether a cold start straight into a deep stack hydrates without hitting #932 on unpatched Nitro UI. U3 observes it, and the answer decides whether cold-start R39 needs the opt-in.

### Sources / Research

- Nitro UI docs: https://nitro-ui.com/docs, navigation components, stack navigator and bundler plugin pages.
- margelo/nitro-ui (main at 0317f91; npm 0.3.0):
  - `packages/bundler` (Vite 8.4.0, Rolldown 1.3.4, `src/plugins.ts`, `src/inlinePlatform.ts`).
  - `packages/nitro-ui-cli/src/appConfig.ts` (non-strict app.json schema) and `src/bundleApp.ts` (`entry` resolved as a real file).
  - `packages/nitro-ui-navigation`:
    - `src/createStackNavigator.tsx:31-41` (pop listener dispatches `StackActions.pop(count)`).
    - `src/createBottomTabNavigator.tsx:33-41` (tab listener dispatches `jumpTo`).
    - `Sources/NitroUINavigation/HybridNavigationStack.swift:113-189` (`updateControllers`, `didShow` count inference, `notifyPop`).
  - `packages/nitro-ui-core/src/specs/Linking.nitro.ts` (only `openURL`).
  - `apps/example/src/App.tsx` (tabs hosting stacks) and `apps/example/__tests__/*.harness.tsx` (harness pattern).
- Upstream issues and PRs: https://github.com/margelo/nitro-ui/issues/932, https://github.com/margelo/nitro-ui/issues/933, #955, PR #970, PR #934, PR #1023.
- `@tanstack/history` 1.162.5 `src/index.ts`: `createHistory` options, `notify` refreshes `location`, blockers run only with `document` and only on push or replace.
- `@tanstack/router-core` 1.171.39:
  - `src/router.ts`: `RouterCore(options, getStoreConfig)`, `commitLocation`, `isServer` early returns at 2232/2341/2387, `window?.origin` at 1295.
  - `src/stores.ts`: injected store config.
  - `src/route.ts`: `UpdatableRouteOptionsExtensions`, `FilebaseRouteOptionsInterface`, `RouteExtensions`.
- `@tanstack/react-router` 1.170.46 `src/route.tsx`, `src/fileRoute.ts`, `src/Transitioner.tsx`, `src/Match.tsx`: shapes to mirror without DOM.
- `@tanstack/router-generator` 1.169.0 `src/config.ts` (`routeTreeFileHeader`/`Footer`, `virtualRouteConfig`, `plugins`), `src/template.ts`, `src/transform/transform.ts:122`.
- `@tanstack/start-plugin-core` `src/start-router-plugin/route-tree-footer.ts`: the `Register` footer pattern.
- `@tanstack/react-native-router` 0.0.1 (official alpha; linear history only, stale against core 1.171): prior art, not a base.
- Next.js parallel routes: https://nextjs.org/docs/app/api-reference/file-conventions/parallel-routes
- Reference monorepo: the local loom repository (Bun workspaces, Turborepo, vite-plus `vp pack`/`vp test`/`vp lint`, shared ts-config, root `patchedDependencies` with `patches/`).
- Reference Start app entry files: the local one-office repository, `apps/web/src/router.tsx` and the tail of `routeTree.gen.ts`.
- `@tanstack/router-core` `src/load-client.ts` (around lines 1488–1495): an invalid match gets pending delay 0, which is why the splash is not a route's pending UI. `@tanstack/react-router` `src/Match.tsx:29`: a route uses its own `pendingComponent`, then `defaultPendingComponent`, with no parent fallback.
- nitro-ui-renderer 0.3.0 README ("Splash screens", "Bundled fonts"), `src/specs/Window.nitro.ts` and `src/specs/Fonts.nitro.ts`.
- nitro-ui app template: `NitroActivity` / `NitroUISceneDelegate` base classes, and the `nitro.json` `environment: bare` autolinking used by `nitro-ui prepare`.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Navigation history is a tree of outlets, and the router reads one location per outlet.** An outlet is one stack of entries: a stack navigator, one tab, or one slot. A tabs layout has one outlet per tab with one focused. A slot layout has one outlet per slot, all visible. `getLocation()` returns the focused primary outlet's top entry. Native stacks, tabs and slots are all the same structure, so slots (R60–R65) do not force a rewrite of the sync core. TanStack's linear `RouterHistory` cannot express per-tab stacks, and the official RN alpha's single stack confirms the limit.
- KTD2. **History runs ahead of native, and a reconciler drives native from committed state.** Router navigations write entries to the outlet tree. The reconciler pushes a native screen when its matches commit or `pendingMs` elapses (R24), using minimal actions (push, `pop(count)`, `jumpTo`, or a keyed reset) dispatched through the `NavigationContainer` ref.
  - A replace that changes the route keeps the replaced screen visible until the new entry commits, so an outlet's desired stack is never empty.
  - A new push into an outlet supersedes that outlet's still-pending entry. Pushes in the same tick keep only the last one.
  - Each entry has a stable native key, separate from `__TSR_key`, carried in a reserved route param. React Navigation's `PUSH` always generates its own route key, and only `reset` and `initialState` keep supplied keys. The reconciler therefore builds expected and actual native state from that param, never from React Navigation route keys.
  - A `replace` to the same leaf route, such as a search-only change, keeps the native key and updates the entry in place with no native dispatch. A replace that changes the route gets a new native key.

  A redirect that replaces a pending entry therefore never shows the pre-redirect screen. The alternative, deriving history from React Navigation state, would force a native push before data arrives.
- KTD3. **Native wins, measured against what the reconciler last dispatched.** Nitro UI reports a swipe-back, back button, sheet dismissal or tab tap only after it has happened, with no veto. The reconciler keeps the ordered list of native states it expects from in-flight actions and consumes them as `onStateChange` acknowledges them. A change counts as native-initiated only when it matches none of them, not when it differs from history. Intermediate states from the reconciler's own dispatches are therefore never misread as user pops. (session-settled: user-approved — chosen over comparing against a single final expected state: two queued pushes would read the intermediate state as a user pop) A native change is written back to the outlet tree with origin `native`, triggers one `notify` and so one `router.load`, and cancels any pending router navigation in that outlet. Guards and redirects after a native pop can only correct forward. The exception is a screen prevented from removal under the #933 opt-in (KTD10).
  - A spurious native pop can produce a state equal to an earlier expected entry, which would leave the reconciler waiting for a later acknowledgement that never comes. After 300 ms with no state reports, the reconciler drops unacknowledged expectations and reconciles from the actual native state.
- KTD4. **Each entry keeps its own committed matches.** `router.state` describes only the focused location, but blurred screens, inactive tabs and other slots still render. An entry snapshots its matches when it commits, and screens render from their entry's snapshot. Refocusing an entry reloads it through `router.load` under `staleTime` (R28). `onEnter`/`onLeave` fire when the first live entry matching a route appears or the last one is removed. Pushing over a screen or switching tabs therefore never fires leave (R19, AE3, AE4).
- KTD5. **The plugin is nitro-router's own Rolldown plugin wrapping `@tanstack/router-generator`.** It reads the JSON options (R46). It scans the routes folder itself, resolving platform variants and slots, and feeds the generator a resolved virtual route list. It constructs the generator with `writeRouteFiles: false`, because the generator's route-file transform would otherwise add `@tanstack/react-router` imports to route files and start a rewrite loop with the watcher. It rewrites imports only in the generated tree, and scaffolds new empty route files itself from a template that imports from `nitro-router`. It appends the `Register` footer through `routeTreeFileFooter` (R50), calls `addWatchFile` on the routes folder, and resolves `.ios`/`.android` suffixes in `resolveId` (R59). TanStack's `router-plugin` has no Rolldown entry and needs Vite's `configResolved`, which Nitro UI's plugin list does not provide. Aliasing `@tanstack/react-router` would break R3.
- KTD6. **The plugin forces router-core into client mode.** `@tanstack/router-core/isServer` resolves to `true` under `node`, `bun` or `worker` conditions, or when `document` is undefined. In that mode `navigate` and `commitLocation` return without doing anything. The plugin's `resolveId` maps it to the client build. `createRouter` also passes `isServer: false` and an `origin`, because otherwise `window?.origin` throws, and leaves scroll restoration off.
- KTD7. **The runtime builds on `RouterCore` with `@tanstack/store` atoms and its own `useSelector` over `useSyncExternalStore`.** `createRouter`, `createRootRoute`, `createFileRoute`, the hooks and `Link` are thin nitro-router subclasses and wrappers of `BaseRoute`/`BaseRootRoute`, mirroring react-router's shapes without DOM. `@tanstack/react-store` is avoided because it peers on `react-dom` (R4).
- KTD8. **Each named slot has its own child `RouterCore`, and the main router owns `children`.** Router-core resolves one match chain per location. Separate routers give each slot its own location, loaders, pending and error state (R61, R63), and the generator emits a typed route tree per slot for `navigate({ slot })` (R64).
  - A slot router's route chain includes the slot's ancestor layouts. Every slot navigation runs global middleware, then the ancestor layouts' middleware, then the slot's own route middleware (R31, R32, R49).
  - Ancestor path params and router context come from the parent router's focused entry.
  - A slot with its own stack renders its own `NavigationContainer` inside `NavigationIndependentTree`, with its own container ref and reconciler instance over that slot's outlet. React Navigation allows only one navigator per screen or container.

  U3 proves two routers sharing one outlet tree before U8 builds on it. No bake-off was run because the user chose the prototype as the proving step.
- KTD9. **Versions are pinned exactly:**
  - nitro-ui-navigation, nitro-ui-renderer and nitro-ui-core 0.3.0
  - React 19.3.0
  - `@tanstack/router-core` 1.171.39 and `@tanstack/history` 1.162.5
  - `@tanstack/router-generator` 1.169.0
  - `@tanstack/store` 0.11.3

  nitro-router declares Nitro UI and React as exact peers. The minimum supported Nitro UI version is the first release containing PR #927 (app bundler plugins). Until it ships, the workspace runs 0.3.0 with the #927 backport, and the docs tell alpha users to apply the same patch. It dispatches raw action objects and imports React Navigation types only, with one runtime exception: `NavigationIndependentTree` for slot containers (KTD8), which nitro-ui-navigation 0.3.0 does not re-export. For that import nitro-router declares `@react-navigation/core` as an exact 7.24.0 peer, so it resolves to the copy nitro-ui-navigation already uses. A second copy breaks hooks, so U1 checks that only one copy resolves.
- KTD10. **Gated features are built behind an explicit opt-in that defaults off.** Stack-reset redirects (R35), deep-link stack building (R39) and cancellable removal (R21) are implemented in nitro-router behind a router option named for the upstream fixes it needs. The docs say the opt-in requires those fixes, the patched example apps turn it on, and the default flips only once Nitro UI releases them.
  - With the opt-in off, a redirect replaces only the current entry, and the docs say back may reach the previous screen. To keep protected data from showing, the redirect also clears the committed match snapshots and cached loader data of every entry left in any outlet whose middleware chain differs from the redirect target's. That covers inactive tabs and slots. Those entries render their pending state until `router.load` re-runs middleware when they regain focus.
  - With the opt-in off, `onBeforeRemove` warns in development and does not block.

  This instantiates the patch-and-upstream Key Decision (governs R21, R35, R39). The opt-in mechanism itself is a planning choice.
- KTD11. **Local fixes and upstream backports live as `bun patch` files under root `patches/` and `patchedDependencies`.** The upstream PR #927 backport for `nitro-ui-bundler`, `nitro-ui-cli` and `nitro-ui-harness` carries the merged runtime source. It omits #927's docs, tests and Android Gradle-plugin change, so U16 adds the Gradle change if the Android build needs it. It is removed when the pinned Nitro UI version contains #927. Only the example apps install nitro-ui-navigation, so the patch reaches only them. nitro-router declares nitro-ui-navigation as a peer, so its consumers never receive the patch. Each patch carries its harness test in the example app. The #933 patch includes the nitrogen-regenerated spec files. This instantiates the patch-and-upstream Key Decision (governs R21, R35, R39, R43). (session-settled: user-directed — chosen over forking the native stack into nitro-router: forbids divergence from Nitro UI)
- KTD12. **A layout's `navigator` must be a string literal.** The generator records only option names, not values. The plugin reads `navigator` from the layout file's `createFileRoute` options with its own parse and emits the route → navigator type map (R15). A non-literal value fails generation with the file name.
- KTD13. **Middleware compiles to `beforeLoad` in nitro-router's own `createFileRoute`.** The runtime wrapper runs the route's own middleware, then the user's `beforeLoad`, merging context (R30–R34). Global middleware is simply `__root`'s middleware (R49). Router-core calls each matched route's `beforeLoad` once, parent to child, so global middleware runs once per navigation and in the order R32 requires. Because nitro-router owns `createFileRoute`'s generics, the merged context type is passed through as the route's `beforeLoad` context. No generator transform is needed.
- KTD14. **Cross-outlet navigation makes the target outlet end exactly at the target.** If the target is already in that tab's or slot's stack, the stack pops to it, otherwise the target is pushed with its parent entries beneath. Back then stays within the outlet, and the tab navigator's own `backBehavior` handles back at a tab root. Navigating to a non-modal target while a modal is up dismisses the modals first.
  - Tabs render their stack only after their first visit. When the target tab's stack has not mounted, the reconciler dispatches `jumpTo` and holds the remaining pushes for that outlet.
  - It dispatches the held pushes when `onStateChange` first reports that tab's nested stack, and it treats the stack's initial route as expected, not as a native change.
- KTD15. **Platform route trees are virtual modules keyed on `ctx.platform`; the on-disk tree serves types.** For each platform, the plugin's scan picks the platform file over the shared one and fills a missing platform with a `notFound()` stub (R57) or fails (R58). The generated tree includes a type-level check that variants agree (R55). The plugin's `resolveId` and `load` serve the platform's virtual tree for every import of the configured `generatedRouteTree` path. `router.tsx`'s `routeTree` import therefore gets that platform's tree, and the on-disk file is never bundled.
- KTD16. **Docs use Astro with Fumadocs, as in loom.** Resolves the brainstorm's deferred docs-stack question.
- KTD17. **The splash is a nitro-router overlay driven by a one-shot cold-start latch, separate from route pending state.** This instantiates the splash Key Decision (governs R40, R68–R70).
  - `nitro-router/entry` calls `Window.showSplashScreen('launch_screen')` before the first render.
  - Once the overlay's first frame, matching the static layer, has committed, it calls `hideSplashScreen()`. The overlay is the configured image, or the `packages/splash` video view.
  - The overlay fades out when both of these hold: the first router load resolved (`router.load` settles, including root middleware, a redirect or an error), and the intro finished (`until: 'ended'`, or `minDurationMs`), capped by `maxDurationMs`.
  - The latch never re-arms, so `router.invalidate()` and later navigations cannot show it again.
- KTD19. **The env plugin replaces `import.meta.env.<NAME>` and `env.<NAME>` reads with literals at build time.** This instantiates the env Key Decision (governs R74–R80).
  - At `buildStart` it loads the env files for `ctx.mode` and `ctx.platform` with Vite's precedence, overlays prefixed process variables, and drops unprefixed names.
  - It imports the schema module the options name, through Rolldown's module loading, and validates the public values with each Standard Schema validator. The first invalid or missing value fails the build with its name and the validator's message.
  - It serves `defineEnv`'s values through a virtual module of inlined literals, so minification removes dead branches.
  - It calls `addWatchFile` on each candidate env file, including ones not yet present, so an edit or a new file reloads the dev app.
- KTD20. **Each subpath is its own `vp pack` entry and `exports` key.** Platform modules that need native code (`state`, `activity`, multi-window) share the one nitro-router Nitro module, so apps link one native module however many subpaths they import. `nitro-router/testing` depends on `nitro-ui-harness` only as an optional peer. This instantiates the subpath Key Decision (governs R81).
- KTD21. **Restoration snapshots the outlet tree as URLs, with each navigator's focused child.** It writes on every committed navigation to an in-memory snapshot that the native base classes read at save time.
  - On launch, the native module reports whether OS-saved state exists. The root then rebuilds the outlet tree by replaying each outlet's URLs through `openUrl` with `source: 'restore'`, so guards run.
  - A redirect during replay truncates that outlet at the redirect. This instantiates the restoration Key Decision (governs R82–R84).
- KTD22. **App state comes from the base classes, per scene or window.** On iOS that is `NitroRouterSceneDelegate`'s four scene lifecycle callbacks. On Android it is a lifecycle observer on `NitroRouterActivity`. Both call `super`. The router stores state per window, and `focusManager` wiring checks for `queryClient` in context once, at router creation (governs R85, R86).
- KTD23. **The devtools bus starts with TanStack's event client, behind nitro-router's own interface.** `@tanstack/devtools-event-client` 0.5.1 cannot run on Hermes: it needs `EventTarget` and `CustomEvent` and has no WebSocket transport (verified in U29). nitro-router's own small bridge, over `nitro-networking`'s WebSocket, feeds the `@tanstack/devtools` 0.17.0 shell. Nitro UI's dev server cannot host extra routes, so in development the `nitro-router/plugin` factory starts its own small HTTP and WebSocket server on a separate port. That server hosts the bus and the panel at `http://localhost:<port>/__nitro-router` and stops with the dev server. App-side code is gated on `__DEV__`, so release builds drop it (governs R99).
- KTD24. **Native UI components share one Nitro view base per platform, and the hosting cost is measured before each component's toolkit is chosen.** U31 measures a SwiftUI `UIHostingController` and a Compose `ComposeView` inside Nitro's layout and inside `List` cells. Components that live in lists fall back to UIKit or Material Views when hosting is too costly. The `ios` and `android` prop stripping and the platform-only import check are bundler transforms in `nitro-router/plugin`, which knows `ctx.platform` (governs R105, R108, R113).
- KTD25. **The i18n port keeps rosa's `core/`, `extract/` and rewrite logic as they are, and replaces only the Vite coordinator.** The new coordinator is a Rolldown plugin: it scans sources at `buildStart`, calls `addWatchFile` on sources and catalogs, and serves a virtual config module holding one lazy `import()` loader per locale, never the messages. The required `gettext-parser@10.0.0` patch comes with it. The binding tracker gains one new root, the `{ t }` argument of `tab`, `screen` and `screenOptions` functions, beside rosa's `useT()`.
  - The runtime keeps rosa's provider and translator object (callable, with `locale`, `setLocale` and `id`). `useLocale()` exposes `locale` and `setLocale`.
  - `setLocale` awaits the catalog, writes the OS per-app language through nitro-router's native module, and updates the provider's locale.
  - Screen-option resolution subscribes to the provider's locale, so only the `tab`, `screen` and `screenOptions` functions re-run. There is no `router.invalidate()`, because loaders never see `t`.
  - Nothing is placed in router context (governs R116–R126).
- KTD26. **The theme rides the same generated-footer registration as the router, is reached only through `useTheme()` and the `{ theme }` option-function argument, and navigators read it through screen options.** The footer imports `src/theme.ts` when it exists. Theme colours resolve per platform at build time through the plugin's `ctx.platform`, and nitro-router passes them to the patched nitro-ui-navigation bar and tab appearance options. Android `dynamicColor` reads the system palette through nitro-router's native module. `setColorScheme` persists the choice and drives Nitro UI's Appearance override (governs R127–R132).
- KTD27. **Notification taps reuse the launch-URL path in nitro-router's native module.**
  - A new `NitroRouterAppDelegate` receives the APNs token callbacks, and the `UNUserNotificationCenter` delegate is set at launch, before any JS runs.
  - On Android, `NitroRouterActivity` reads the tap from the launch intent and from `onNewIntent`. A FirebaseMessagingService reports tokens and foreground messages.
  - Taps join the same buffer as launch URLs (U15), so cold-start taps wait for the router. Foreground messages go to JS, which resolves the focused match's `notification.foreground` or `__root`'s `onForeground`, then shows a banner, a toast or nothing.
  - Local scheduling uses `UNUserNotificationCenter` on iOS and `AlarmManager` with notification channels on Android (governs R133–R142).
- KTD28. **Toasts render through nitro-router's own overlay, and use Android's native Snackbar only when the resolved config allows it.**
  - The toast queue lives in JS. It resolves each toast against built-in defaults, `__root`, the nearest route and the call, and `router.navigate({ toast })` enqueues on the transition's commit.
  - Android's Snackbar is bottom-only with limited colours, so it renders a toast only when the resolved config is `position: 'bottom'` with nothing beyond colour changes. That keeps its keyboard avoidance and TalkBack behaviour.
  - Everything else, on both platforms, uses the overlay. That covers top and centre positions, custom width or radius, blur, and `custom` and `render` variants.
  - The overlay sits above native modals and sheets: a separate `UIWindow` at a high window level on iOS, and an activity-attached window on Android.
  - U45 first verifies that Nitro UI can mount a second React root in a separate native window. If it cannot, the overlay falls back to a root-level layer above the navigators in `__root`, and the docs say modals cover it (governs R143–R150).
- KTD29. **Telemetry is an event stream from the router with pluggable adapters, tree-shaken away when `__root` sets no `telemetry`.**
  - The plugin sees whether `__root` declares `telemetry` and otherwise replaces the module with a no-op, so the bundle carries none of it.
  - Router events (screen focus and blur from the reconciler, navigation phases from router-core's lifecycle events, errors from boundaries and global handlers) become typed telemetry events and OpenTelemetry-shaped spans.
  - A queue persisted in nitro-mmkv batches delivery, holds everything until consent, and flushes on backgrounding (U21's app state) or when the network returns.
  - Adapters implement one public interface.
  - The Sentry adapter uses `@sentry/core` with a transport bridged to the native SDK, so JS and native events share one session and breadcrumbs (governs R151–R162).
- KTD30. **Headless JS: iOS reuses Nitro UI's launch path, and Android moves runtime ownership to the `Application` through a `bun patch`.**
  - On iOS, `NitroRouterAppDelegate` registers the `BGTaskScheduler` handlers for every discovered task inside `didFinishLaunching`, as iOS requires, and forwards each run to JS. That JS is already running.
  - On Android, the nitro-ui-runtime patch adds a process-scoped runtime host. `NitroActivity` attaches to it, and WorkManager workers and the FCM service obtain it and post work to the main Looper.
  - In Debug, a headless wake-up checks for a live dev runtime and otherwise skips the task and logs why (R165).
  - The upstream PR asks for a protected or pluggable runtime provider on `NitroActivity` (governs R163–R165, R170).
- KTD31. **Turso runs local-only by default through a small Nitro module that installs Turso's own JSI host objects into Nitro UI's Hermes runtime. The rest of the stack layers on it, and sync is an optional layer on top.**
  - The module replaces `NativeModules.Turso.install()` and supplies a filesystem implementation. Sync I/O uses nitro-networking's `fetch`.
  - Drizzle uses its `tursodatabase` driver. TanStack DB's persistence uses a `SQLiteDriver` over the same connection.
  - The plugin bundles Drizzle's generated migrations into a virtual module, which the root runs inside the splash latch before the first load.
  - An optional `__root` `sync` policy schedules Turso `pull()` on foreground, reconnect, an interval and tasks, and debounces `push()`. The custom-API path is a generic outbox: collection handlers enqueue changes in an MMKV collection, and a replayer sends them in order with backoff when `useNetwork` reports online. Without either, the database makes no network requests (governs R174–R181, R183, R184).
- KTD32. **Auth is a thin adapter layer over three native primitives, wired into the router through middleware and invalidation.**
  - `secureStore`, `openAuthSession` and `pkce()` live in nitro-router's native module.
  - `createAuth` keeps the adapter's session in memory and subscribes to `onChange`, which calls `router.invalidate()`. `auth.state()` feeds `__root`'s `beforeLoad`.
  - `requireAuth` is ordinary middleware (U13). With the gated opt-in on, its redirect resets the stacks. With it off, the existing data-clearing path applies (KTD10).
  - The return target rides in the `redirect` search param, checked against the route tree, so it can never point outside the app.
  - A pending `openAuthSession` registers its callback with the URL store (U15), which consumes a matching URL before routing (governs R185–R196).
- KTD33. **One CSS-to-native core serves both front ends, and both run at build time in Rolldown.**
  - Tailwind's engine and StyleX's compiler each produce CSS. lightningcss parses it, and the core maps each declaration to `layout`, `style` or `Text` props.
  - The core splits each element's classes into a static part, hoisted as constants, and a dynamic part, keyed by condition in an atomic lookup table.
  - A small runtime merger subscribes only components with dynamic conditions to the matching condition sources: the theme colour scheme, window size, press and focus state, group context, and the reduced-motion setting.
  - Transitions compile to native `view.animate()` calls.
  - `ios:` and `android:` and their StyleX equivalents are resolved per `ctx.platform`, so the other platform's styles never reach the bundle.
  - The core lives in `packages/style`, and nitro-router adds only theme sharing, `nitro-router/ui` defaults and the devtools panel (governs R208–R222).
- KTD34. **Convention paths resolve from one `srcDirectory`, and platform resolution covers tsconfig `paths` aliases.**
  - One resolver turns the plugin options into absolute paths, relative to `srcDirectory`, and every plugin (generator, theme, flags, tasks, env, tailwind, i18n, platform) reads paths only through it. Nothing hard-codes `src/`. This replaces the fixed paths in `plugin/theme.ts`, `plugin/flags.ts` and `plugin/tasks.ts`, and the generated-tree-relative `routerEntry` in `plugin/options.ts`.
  - `routeFileIgnorePattern` is compiled once and shared by `scanRoutes`, `scanSlots`, the generator config and the platform plugin, which must treat ignored files as ordinary modules. Today `modules/Foo.ios.tsx` under the routes folder, imported on Android, becomes a MISSING_ROUTE stub (`plugin/platform.ts`).
  - Rolldown applies tsconfig `paths` by default but ignores `moduleSuffixes`, and the platform plugin skips any source not starting with `.` or `/`. For a source matching a `paths` pattern (read from the app tsconfig, following `extends`), the plugin tries `this.resolve(`${source}.${platform}`, importer, { skipSelf: true })` first, then the bare path. Bare package imports are never retried.
  - Test setups and `nitro-router/testing` set Vite 8's `resolve.tsconfigPaths: true` and use the same platform plugin.
  - Governs R257–R259. (session-settled: user-directed, 2026-12-05)
- KTD18. **nitro-router's native code lives in the `nitro-router` package itself, and video in `packages/splash`.**
  - `apps/router/nitro.json` declares `"environment": "bare"`, so `nitro-ui prepare` autolinks it.
  - `apps/router/ios/` and `apps/router/android/` hold the Nitro module (initial and incoming URLs, splash overlay hooks) and the two base classes (R71).
  - The CLI (`apps/router/src/cli/`, binary `nitro-router`) edits native files with small targeted text patches it can detect and re-apply idempotently. `doctor` runs the same detection without writing.
  - `packages/splash` is a separate Nitro module: an `AVPlayerLayer` view on iOS and a Media3 view on Android, muted with no controls. nitro-router loads it only when `splash.intro.video` is set.

### High-Level Technical Design

Components and the two directions of sync:

```mermaid
flowchart TB
  subgraph Build["Build time (Nitro UI bundler)"]
    AJ["app.json bundler.plugins: nitro-router/plugin + JSON options"] --> PL["nitro-router plugin"]
    PL --> SC["route scan: platform variants, slots, navigator literals"]
    SC --> GEN["@tanstack/router-generator (virtual route list)"]
    GEN --> RT["routeTree.gen.ts on disk + Register footer"]
    SC --> VT["virtual per-platform route tree"]
  end
  subgraph Run["Runtime (device)"]
    EN["nitro-router/entry"] --> GR["getRouter() from src/router.tsx"]
    EN --> AP["__root.tsx root route (providers, context, global middleware)"]
    EN --> SP["Splash overlay (cold-start latch)"]
    GR --> RC["RouterCore (main) + slot RouterCores"]
    HI["Outlet-tree history"] -- "subscribe: router.load" --> RC
    RC -- "navigate: push / replace" --> HI
    RC -- "committed matches" --> RE["Reconciler"]
    HI -- "entries by key" --> RE
    RE -- "push / pop(count) / jumpTo via container ref" --> NN["nitro-ui-navigation NavigationContainer"]
    NN -- "onStateChange diff vs expected" --> RE
    RE -- "native write-back (origin native)" --> HI
    NN --> NH["Native stack, tab and split hosts"]
  end
  VT --> EN
```

Router-initiated push and native swipe-back:

```mermaid
sequenceDiagram
  participant U as User code / Link
  participant R as RouterCore
  participant H as Outlet history
  participant X as Reconciler
  participant N as nitro-ui-navigation
  U->>R: navigate('/notes/42')
  R->>H: push (entry k2, pending)
  H-->>R: notify -> load
  R-->>X: matches committed (or pendingMs elapsed)
  X->>N: dispatch push(params.native = k2), expected = [k1, k2]
  N-->>X: onStateChange, native keys from params [k1, k2] equal expected, ignore
  Note over N: User swipes back, UIKit finishes the pop
  N-->>X: onStateChange [k1] differs from expected
  X->>H: nativePopped(outlet, 1)
  H-->>R: notify -> load('/notes')
  R-->>X: committed, desired [k1] equals actual, no dispatch
```

Entry lifecycle:

```mermaid
stateDiagram-v2
  [*] --> Pending: router push
  Pending --> Superseded: newer navigation or native change in the outlet
  Pending --> Committed: matches commit
  Pending --> Mounted: pendingMs elapsed (pending screen)
  Committed --> Mounted: reconciler dispatches native push
  Mounted --> Committed: data commits for a pending screen
  Mounted --> Removed: native pop or router pop
  Superseded --> [*]
  Removed --> [*]
```

Outlet tree shape (directional guidance):

```text
OutletTree   := Outlet(root stack)
Outlet       := { id, kind: stack | tab | slot, entries: Entry[], focusedChild?: OutletId }
Entry        := { nativeKey (stable; carried in RN route params), tsrKey (= __TSR_key), href, state, status, matches?, children?: Outlet[] }
location()   := top entry of the focused path through primary outlets
slotLocation(slot) := top entry of that slot's outlet
```

### Risks

| Risk | Decision |
|---|---|
| Published Nitro UI 0.3.0 lacks app bundler plugins (upstream PR #927 merged after the release). | Mitigated: backport #927 through `bun patch` (KTD11). U5 verifies that a plugin listed in sync-lab's `app.json` runs in both the dev server and a release build. Raise the minimum Nitro UI version when a release contains it. |
| Screen content is laid out under the translucent iOS navigation bar, so controls near the top get no taps. U3 first read this as an iOS 27 overlay bug, and U7 showed plain nitro-ui-navigation behaves the same. | Resolved without a patch: screens pad by `useSafeAreaInsets().top`. Default screen and example layouts follow that rule (see `docs/solutions/ui-bugs/content-under-native-nav-bar-blocks-taps.md`). |
| The #932 patch does not remove every spurious pop, for example during a swipe overlapping a router push. | Mitigated: U2's harness covers the issue's cases, and U3's rapid-navigation scenarios run on the patched build. A remaining failure stops work at U3. |
| `@tanstack/router-generator`'s virtual route list cannot carry platform variants or slot folders with correct route ids. | Mitigated: U5 pins generator output with fixtures first. If the virtual list cannot express them, the plugin emits those trees itself and keeps the generator for the main tree only. Decided at U8 and U9 against the fixtures. |
| A child `RouterCore` per slot (KTD8) cannot be typed through one `Register`. | Mitigated: U3 proves the runtime side, and U8 starts with the slot type tests. If typing fails, slot routes are typed from the generated per-slot tree directly, without `Register`. |
| Nitro UI's JS runtime lacks `URL`, `URLSearchParams` or another global router-core needs. | Mitigated: U3 checks at startup, and nitro-router ships minimal polyfills for what is missing. |
| nitro-ui-navigation changes weekly, and open PRs #934, #970 and #1023 touch the same code as the patches. | Accepted: exact pins (KTD9). The patches are rebased when Nitro UI is bumped, which is a deliberate, separate change. |
| A generator upgrade changes the import module or file layout the rewrite depends on. | Mitigated: exact pin plus U5's fixture snapshots, which fail on any change. |

### Implementation Constraints

- Files are TypeScript under `apps/router/src/`, built with `vp pack` into `dist`, and tested with `vp test`, following loom's `apps/kello/vite.config.ts`.
- The package exports are `nitro-router`, `nitro-router/plugin`, `nitro-router/plugin/env`, `nitro-router/env` and `nitro-router/entry`, plus the `nitro-router` CLI binary.
- No DOM globals in runtime code (R44). Runtime code never imports `react-dom` or `@tanstack/react-router` (R4). From `@react-navigation/core` it imports only `NavigationIndependentTree` (KTD9).
- Native verification uses the example apps on the iOS simulator through the device automation tools, plus `nitro-ui test` harness tests. Android runs in U16 and for the Android half of U12.

### Output Structure

```text
apps/router/
  src/
    index.ts                 public runtime API
    router/                  createRouter, routes, Register, hooks, Link
    history/                 outlet-tree history
    native/                  reconciler, navigators, screen options, events
    slots/                   slot routers and useSlots
    middleware/              createMiddleware
    linking/                 launch URL, incoming URLs
    splash/                  splash overlay and cold-start latch
    state/                   app state hooks (nitro-router/state)
    activity/                shortcuts, widgets, Live Activities, Handoff (nitro-router/activity)
    restore/                 navigation state restoration
    window/                  openWindow, useWindow
    testing/                 renderRouter and harness helpers (nitro-router/testing)
    i18n/                    ported core, extract, rewrite, runtime translator (nitro-router/i18n)
    plugin/i18n/             Rolldown coordinator, virtual config, lazy catalog loaders
    theme/                   defineTheme, useTheme, native appearance mapping (nitro-router/theme)
    devtools/                event client, on-device overlay (nitro-router/devtools)
    plugin/devtools/         dev-server bus and browser panel
    ui/                      shared native components, ios/ and android/ platform-only sets
    cli/                     setup, splash, doctor
    entry/                   nitro-router/entry root
    plugin/                  Rolldown plugin, scan, generator wrapper
    plugin/env/              env-file loading, prefix filter, validation, inlining
    env.ts                   defineEnv runtime API
  ios/, android/             Nitro module and NitroRouterSceneDelegate / NitroRouterActivity
  nitro.json                 bare-environment autolinking
  test/types/                type tests
apps/docs/                   Astro + Fumadocs site
packages/examples/
  sync-lab/                  U3 prototype app
  kitchen-sink/              navigators, slots, platform routes, native UI, devtools (R43)
  notes-offline/, settings/, chat/, todo-rest/   stack-specific examples (R182)
packages/splash/             optional video intro Nitro module
packages/style/              standalone styling: CSS-to-native core, Tailwind and StyleX front ends
patches/                     nitro-ui-navigation patches
```

---

## Implementation Units

| U-ID | Title | Key files | Depends on |
|---|---|---|---|
| U1 | Workspace and toolchain bootstrap | `package.json`, `apps/router/*`, `packages/examples/sync-lab/` | — |
| U2 | #932 patch for nitro-ui-navigation | `patches/`, `packages/examples/sync-lab/__tests__/` | U1 |
| U3 | History-sync prototype (go/no-go gate) | `apps/router/src/history/`, `apps/router/src/native/` | U1, U2 |
| U29 | Devtools bus and Navigators sync panel | `apps/router/src/plugin/devtools/`, `apps/router/src/devtools/` | U3 |
| U4 | Router runtime and route API | `apps/router/src/router/` | U3 |
| U5 | Generator plugin | `apps/router/src/plugin/` | U4 |
| U20 | Typed env plugin | `apps/router/src/plugin/env/`, `apps/router/src/env.ts` | U1 |
| U6 | Entry, `__root` and app root | `apps/router/src/entry/`, `apps/router/src/router/rootRoute.ts` | U4, U5 |
| U7 | Native navigators and modals | `apps/router/src/native/` | U3, U6 |
| U8 | Parallel routes (slots) | `apps/router/src/slots/`, `apps/router/src/plugin/` | U7 |
| U9 | Platform route variants | `apps/router/src/plugin/` | U5 |
| U10 | Screen options | `apps/router/src/native/screenOptions.ts` | U7 |
| U11 | #933 patch for nitro-ui-navigation | `patches/`, example harness tests | U3 |
| U12 | Native events | `apps/router/src/native/events.ts` | U7, U11 |
| U13 | Middleware and redirects | `apps/router/src/middleware/` | U6, U7 |
| U14 | Data loading, pending and preload | `apps/router/src/router/`, `apps/router/src/native/` | U7, U13 |
| U15 | Deep links, native module and CLI | `apps/router/src/linking/`, `apps/router/ios/`, `apps/router/android/`, `apps/router/src/cli/` | U13 |
| U19 | Splash: launch layer, intro overlay, video module | `apps/router/src/splash/`, `apps/router/src/cli/`, `packages/splash/` | U6, U7 |
| U28 | Router test harness (`nitro-router/testing`) | `apps/router/src/testing/` | U7 |
| U21 | App lifecycle state | `apps/router/src/state/`, native base classes | U7, U15 |
| U22 | Status bar and orientation per screen | `patches/`, `apps/router/src/native/screenOptions.ts` | U10, U11 |
| U23 | Navigation state restoration | `apps/router/src/restore/`, native base classes | U8, U15, U21 |
| U24 | Shortcuts and Handoff | `apps/router/src/activity/`, `apps/router/src/cli/setup.ts` | U15 |
| U25 | Widgets and Live Activities | `apps/router/src/activity/`, native module | U15, U19 |
| U26 | Multi-window | `apps/router/src/window/`, `apps/router/src/entry/` | U6, U15, U21, U23 |
| U27 | Android predictive back | `patches/`, `apps/router/src/native/` | U11, U12 |
| U30 | Devtools panels and on-device overlay | `apps/router/src/plugin/devtools/`, `apps/router/src/devtools/` | U29, U8, U13, U15, U20, U23 |
| U31 | Native UI foundation and hosting-cost spike | `apps/router/src/ui/`, `apps/router/src/plugin/ui/`, native views | U5, U7, U9 |
| U32 | Router-integrated UI: Button, Menu, ContextMenu, SegmentedControl, bar items | `apps/router/src/ui/`, `apps/router/src/native/screenOptions.ts` | U31, U10, U14 |
| U33 | Shared controls: Switch, Slider, Picker, DatePicker, ProgressView, Alert, ActionSheet, BottomSheet, TextField, SearchBar | `apps/router/src/ui/` | U31 |
| U34 | Remaining shared set and layout aliases | `apps/router/src/ui/` | U31 |
| U35 | iOS-only components | `apps/router/src/ui/ios/` | U31 |
| U36 | Android-only components | `apps/router/src/ui/android/` | U31 |
| U37 | Part-3 review residuals | `apps/router/src/native/`, `apps/router/src/splash/`, `packages/splash/`, `apps/router/src/plugin/` | U12, U19 |
| U38 | Part-4 review residuals | `apps/router/src/cli/linking.ts`, `apps/router/ios/`, `apps/router/android/`, `apps/router/src/restore/`, `apps/router/src/splash/` | U15, U23, U37 |
| U39 | i18n core port and build plugin | `apps/router/src/i18n/`, `apps/router/src/plugin/i18n/`, `patches/gettext-parser@10.0.0.patch` | U5 |
| U40 | i18n hooks, option-function `t`, locale switch and native locale | `apps/router/src/i18n/runtime/`, native module, `apps/router/src/cli/setup.ts` | U39, U6, U10, U15 |
| U41 | i18n extractor roots, CLI and Intl check | `apps/router/src/i18n/extract/`, `apps/router/src/cli/i18n.ts` | U39, U40 |
| U42 | Theming | `apps/router/src/theme/`, `patches/nitro-ui-navigation@0.3.0.patch` | U5, U6, U10, U22 |
| U43 | Notifications native setup and API | `apps/router/src/notifications/`, `apps/router/src/plugin/notifications.ts`, native module, `apps/router/src/cli/setup.ts` | U15, U19, U21 |
| U44 | Notification routing, per-route option, testing and devtools | `apps/router/src/notifications/`, `apps/router/src/router/augment.ts`, `apps/router/src/testing/`, devtools panel | U43, U13, U28, U30 |
| U45 | Toasts: API, styling, `__root` defaults and overlay window | `apps/router/src/ui/toast/`, `apps/router/src/router/augment.ts`, `apps/router/src/plugin/footer.ts`, native module | U31, U42, U43 |
| U46 | Telemetry core: events, screen views, traces, consent and queue | `apps/router/src/telemetry/`, `apps/router/src/router/augment.ts`, `apps/router/src/plugin/telemetry.ts` | U7, U12, U14, U21 |
| U47 | Sentry and PostHog adapters, native crash reporting and symbol upload | `apps/router/src/telemetry/sentry/`, `apps/router/src/telemetry/posthog/`, `apps/router/src/cli/`, native module | U46, U15, U19 |
| U48 | Telemetry privacy manifest and devtools stream | `apps/router/src/cli/setup.ts`, devtools panel | U46, U30 |
| U49 | Separate native bar items and bottom toolbar | `patches/nitro-ui-navigation@0.3.0.patch`, `apps/router/src/native/screenOptions.tsx` | U32 |
| U50 | Headless JS runtime: iOS dispatch, Android runtime host patch | `patches/nitro-ui-runtime@0.3.0.patch`, native module, `apps/router/src/cli/setup.ts` | U15, U21 |
| U51 | Background tasks and transfers | `apps/router/src/tasks/`, `apps/router/src/plugin/tasks.ts`, native module | U50, U5 |
| U52 | Silent pushes | `apps/router/src/notifications/`, native module | U50, U44 |
| U53 | Network state and offline behaviour | `apps/router/src/state/network.ts`, `apps/router/src/router/augment.ts`, `apps/router/src/state/sync.ts` | U21, U14 |
| U54 | Turso Nitro module | `packages/turso/` (or `apps/router/native/turso`), native module | U1 |
| U55 | Drizzle driver and bundled migrations | `apps/router/src/db/drizzle.ts`, `apps/router/src/plugin/db.ts` | U54, U19 |
| U56 | TanStack DB persistence and collections | `apps/router/src/db/persistence.ts`, `apps/router/src/db/collections.ts` | U54, U55 |
| U57 | Optional sync: Turso policy, custom-API outbox, integrations | `apps/router/src/db/sync.ts`, `apps/router/src/router/augment.ts` | U56, U51, U52, U53, U45, U46 |
| U58 | Example: notes-offline | `packages/examples/notes-offline/` | U57 |
| U59 | Example: settings | `packages/examples/settings/` | U56, U40, U42, U45, U70 |
| U60 | Example: chat | `packages/examples/chat/` | U44, U45, U56, U64, U66 |
| U61 | Example: todo-rest | `packages/examples/todo-rest/` | U53, U57 |
| U62 | Native auth pieces: secure store, auth session, PKCE | native module, `apps/router/src/auth/native.ts` | U15 |
| U63 | `createAuth`, `requireAuth`, session lifecycle | `apps/router/src/auth/`, `apps/router/src/router/augment.ts` | U62, U13, U46, U30 |
| U64 | Auth adapters: WorkOS, Better Auth, OIDC | `apps/router/src/auth/workos/`, `apps/router/src/auth/better-auth/`, `apps/router/src/auth/oidc/` | U63 |
| U66 | Biometric unlock | native module, `apps/router/src/auth/biometrics.ts`, `apps/router/src/auth/lock/` | U62, U63, U19, U21 |
| U65 | Deep-linking additions: web links, links export, route `linking`, link testing | `apps/router/src/cli/links.ts`, `apps/router/src/cli/setup.ts`, `apps/router/src/router/augment.ts`, `apps/router/src/testing/` | U15, U28 |
| U67 | Styling core: CSS to Nitro UI props, conditions, transitions | `packages/style/src/core/`, `packages/style/src/runtime/` | U5 |
| U68 | Tailwind front end | `packages/style/src/tailwind/`, `apps/router/src/plugin/tailwind.ts` | U67 |
| U69 | StyleX front end | `packages/style/src/stylex/`, `apps/router/src/plugin/stylex.ts` | U67 |
| U70 | Router styling integration: theme tokens, UI defaults, devtools panel | `apps/router/src/style/`, `apps/router/src/ui/`, devtools panel | U67, U68, U69, U42, U32, U30 |
| U71 | Permissions | `apps/router/src/permissions/`, `apps/router/src/plugin/permissions.ts`, native module | U13, U15, U40 |
| U72 | In-app purchases | `apps/router/src/purchases/`, native module | U13, U46 |
| U73 | Feature flags and experiments | `apps/router/src/flags/`, `apps/router/src/plugin/flags.ts` | U13, U46, U19 |
| U74 | Secure screens and capture detection | native module, `apps/router/src/router/augment.ts` | U7, U66 |
| U75 | Sheet detents | `patches/nitro-ui-navigation@0.3.0.patch`, `apps/router/src/native/sheet.ts` | U7, U11, U14 |
| U76 | Search indexing | `apps/router/src/spotlight/`, native module | U15, U24 |
| U77 | Header search bar | `patches/nitro-ui-navigation@0.3.0.patch`, `apps/router/src/native/headerSearch.ts` | U10, U49 |
| U78 | Sharing | `apps/router/src/share/`, native module | U65 |
| U79 | Route forms and keyboard | `apps/router/src/form/`, `apps/router/src/native/keyboard.ts` | U12, U11, U40 |
| U80 | Accessibility | `apps/router/src/a11y/`, native module, devtools panel | U7, U30 |
| U81 | Device helpers | `packages/device/` (one Nitro module per helper), `apps/router/src/device/` | U1 |
| U83 | Configurable paths and tsconfig aliases | `apps/router/src/plugin/` (options, paths resolver, generator, theme, flags, tasks, platform), `apps/router/src/cli/`, `apps/router/src/testing/`, examples | U5, U9, U20, U26, U39, U51, U68, U73 |
| U84 | Tab bar accessory slot | `patches/nitro-ui-navigation@0.3.0.patch`, `apps/router/src/native/`, `apps/router/src/router/augment.ts`, examples | U8, U7, U49 |
| U85 | Native UI conformance: bars, navigation and modals | `patches/nitro-ui-navigation@0.3.0.patch`, `apps/router/src/native/screenOptions.tsx`, examples | U7, U10, U49, U84 |
| U86 | Native UI conformance: controls, forms and theming | `apps/router/ios/ui/`, `apps/router/android/.../ui/`, `apps/router/src/ui/`, examples | U33, U42, U49, U70 |
| U87 | Native tab variants | `patches/nitro-ui-navigation@0.3.0.patch`, tabs options in `augment.ts`, examples | U7, U84 |
| U88 | Android build-time Material colour resources | `apps/router/src/cli/` (setup), `apps/router/src/plugin/theme.ts`, Android theme XML, examples | U86 |
| U89 | Framework UI follow-ups from the example critics | `apps/router/ios/ui/`, `apps/router/android/.../ui/`, `apps/router/src/ui/`, `patches/nitro-ui-navigation@0.3.0.patch` (bar items, after U87) | U85, U86, U87, U88 |
| U82 | Part-6 review residuals | `apps/router/src/ui/dialogs.ts`, `apps/router/ios/ui/HybridSharedControls.swift`, `apps/router/src/theme/`, Android BottomSheet, bar-item registry | U33, U42, U49 |
| U16 | Example app: kitchen-sink | `packages/examples/kitchen-sink/` | U8–U15, U19, U21–U27, U30, U32–U34 |
| U17 | Update the existing docs site | `apps/docs/` (existing, from `feat/build-router-docs`) | U16, U59, U60, U83 |
| U18 | Upstream PRs to margelo/nitro-ui | `patches/` (source of the diffs) | U2, U11 |

### U1. Workspace and toolchain bootstrap

**Goal:** A working Bun + Turborepo workspace with a buildable, testable `nitro-router` package and an empty Nitro UI app for the prototype.

**Requirements:** R41, R4

**Dependencies:** none

**Files:**
- `package.json`, `turbo.json`, `vite.config.ts` (add `patchedDependencies` and the `test` pipeline)
- `apps/router/package.json`, `apps/router/vite.config.ts`, `apps/router/tsconfig.build.json`, `apps/router/src/index.ts`
- `packages/examples/sync-lab/` (created from the `create-nitro-ui` template: `app.json`, `package.json`, `src/index.tsx`, `ios/`, `android/`)
- `apps/router/src/index.test.ts`

**Approach:**
1. Add exact-pinned dependencies per KTD9 to `apps/router`: `@tanstack/router-core`, `@tanstack/history` and `@tanstack/store` as dependencies, React and the nitro-ui packages as exact peers. `@tanstack/router-generator` is a dependency used only by the plugin entry.
2. Configure `vp pack` with entries `src/index.ts`, `src/plugin/index.ts` and `src/entry/index.tsx`, mirroring loom's pack config.
3. Generate `packages/examples/sync-lab` with the `create-nitro-ui` template, and add `nitro-router` as a `workspace:*` dependency.
4. Run `bun install` and confirm the iOS app builds and launches unchanged.
5. Declare `@react-navigation/core` 7.24.0 as an exact peer (KTD9). Check that the workspace resolves a single copy.

**Patterns to follow:** loom `package.json` (workspaces, scripts, `patchedDependencies`), `apps/kello/vite.config.ts` (pack config).

**Test scenarios:**
- A smoke test imports the package entry and asserts the module loads with no `react-dom` in its resolved dependency graph.

**Verification:** `bun run build`, `bun run typecheck` and `bun run test` pass. The sync-lab app launches on the iOS simulator showing the template screen.

### U2. #932 patch for nitro-ui-navigation

**Goal:** On iOS, resets, replace-all and quick push-pop-push no longer lose routes in the example apps.

**Requirements:** R35, R39, R9 (enables), Key Decision on patch-and-upstream

**Dependencies:** U1

**Files:**
- `patches/nitro-ui-navigation@0.3.0.patch`, root `package.json` (`patchedDependencies`)
- `packages/examples/sync-lab/__tests__/stack-sync.harness.tsx`

**Approach:**
1. Create the patch with `bun patch nitro-ui-navigation` (KTD11).
2. In `Sources/NitroUINavigation/HybridNavigationStack.swift`, coalesce `appendChild`, `insertBefore` and `removeChild` into one `setViewControllers` per React commit.
3. Replace the `expectedCount - viewControllers.count` pop inference in `didShow` with a comparison of controller identity against the last requested array. A user pop is reported only for controllers that left without being requested.
4. Leave Android untouched; it does not have the bug.
5. Port the issue's harness cases into the sync-lab app.

**Execution note:** Reproduce each harness case failing on unpatched 0.3.0 first, then apply the patch.

**Patterns to follow:** nitro-ui `apps/example/__tests__/*.harness.tsx`; PR #970's single update per commit.

**Test scenarios:**
- `reset` to `[Home, Detail]` ends with Detail on top and both routes in state.
- Push, pop and push 50 ms apart ends on the second pushed route.
- A push dispatched in the tick the container becomes ready stays applied.
- Replacing every screen at once (#955) shows only the new screens.
- A real swipe-back still reports exactly one pop.
- A cancelled swipe-back reports none.

**Verification:** `nitro-ui test --platform ios stack-sync` passes in sync-lab with the patch, and the reproduction cases fail without it.

### U3. History-sync prototype (go/no-go gate)

**Goal:** Prove on the iOS simulator that router-driven and native-driven navigation keep router location, the outlet tree and the native screens in agreement across stacks and tabs, with the data model already slot-shaped.

**Requirements:** R9, R10, R7, R60, R61 (data model only); KTD1–KTD4, KTD6, KTD8

**Dependencies:** U1, U2

**Files:**
- `apps/router/src/history/outletHistory.ts`, `apps/router/src/history/outletHistory.test.ts`
- `apps/router/src/native/reconciler.ts`, `apps/router/src/native/reconciler.test.ts`
- `apps/router/src/router/runtime.ts` (minimal `RouterCore` construction per KTD6 and KTD7)
- `packages/examples/sync-lab/src/` (hand-written code-based route tree: two tabs, each a stack of list and detail, plus a persistent `player` slot with two screens, under a layout with a `$space` path param and a middleware that adds `context.space`)
- `packages/examples/sync-lab/__tests__/sync.harness.tsx`

**Approach:**
1. Build the outlet-tree history (KTD1) on `createHistory`.
   - Native write-back entry points: popped, tab selected.
   - A snapshot read for the reconciler.
   - Guard `back` and `go` with `canGoBack`.
2. Build the reconciler (KTD2, KTD3).
   - Diff desired entries (by key) against the expected native state.
   - Dispatch minimal raw actions through the container ref.
   - Append each dispatch's resulting native state to an ordered expected list at dispatch time.
   - Consume expected states as `onStateChange` acknowledges them; classify a state as native only when it matches none.
3. Construct `RouterCore` in client mode (KTD6), with the main router plus one child router for the `player` slot sharing the outlet tree. The slot gets its own container inside `NavigationIndependentTree` (KTD8).
4. Wire the lab app by hand, with no generator yet.
5. Check runtime globals at startup: `URL`, `URLSearchParams`, `AbortController`, `queueMicrotask`, `self`.
6. Run the simulator matrix twice: once with the U2 patch, and once on stock nitro-ui-navigation 0.3.0. Only the patched run gates U4. The stock run records which ungated default behaviours fail for apps that do not carry the patch, and feeds the Goal Capsule stop condition.

**Execution note:** Write the outlet-history and reconciler tests before the code. They are pure and need no device. Then drive the simulator matrix below.

**Technical design:** see High-Level Technical Design.

**Patterns to follow:** `@tanstack/history` `createMemoryHistory` for entry and index handling; react-router `Transitioner` for subscribe-once and the initial load.

**Test scenarios:**
- Pure: pushing on the focused tab adds one entry with a new key, and `location` is its href.
- Pure: `nativePopped(outlet, 2)` removes the top two entries, notifies once, and leaves other tabs unchanged.
- Pure: selecting another tab makes `location` that tab's top entry, and both stacks keep their entries.
- Pure: an `onStateChange` state equal to the expected state after a reconciler push produces no write-back.
- Pure: an intermediate state during two queued router pushes produces no write-back.
- Pure: a native pop while a router push is pending cancels the pending entry, and the user lands on the revealed entry.
- Pure: navigating the `player` slot changes only its outlet, and the main `location` is unchanged.
- Pure: `back` at the root of an outlet does not notify.
- Pure: after a reconciler push, an `onStateChange` state whose React Navigation route key is a generated `Detail-…` key, mapped by the native-key param, equals expected and produces no write-back.
- Pure: a search-only `replace` on a mounted entry keeps its native key and produces no reconciler dispatch.
- Pure: a router navigation to an unvisited tab dispatches `jumpTo` only, then dispatches the held push once that tab's stack first appears in `onStateChange`. The stack's initial route is not written back as a native change.
- Pure: a `player` slot loader reads `$space` and `context.space` from the parent layout, and invalidating the main router refreshes them in the slot.
- Simulator: tapping a link pushes detail, and the router location, the outlet tree and the visible screen all show `/a/1`.
- Simulator: `router.history.back()` pops natively.
- Simulator: swipe-back from detail updates the router location to `/a`, with no extra native pop.
- Simulator: the header back button behaves the same as swipe-back.
- Simulator: tapping tab B shows B's stack. Router location becomes B's top. Tapping A returns to A's detail with its back button (AE4 shape).
- Simulator: a router navigation to B's detail from tab A switches tabs and pushes (KTD14).
- Simulator: three rapid router pushes then two rapid swipe-backs end in agreement.
- Simulator: navigating the player slot leaves the main tab's screen and location untouched.
- Simulator: the main tab stacks and the player slot's stack mount together without React Navigation's multiple-navigator error.
- Simulator: a router navigation to detail in a never-visited tab B lands on B's detail with B's list beneath it.
- Stock 0.3.0 run (recorded, not gating): push-pop-push, a single-screen replace and a redirect replace, alongside the full matrix.
- Observation, not pass/fail: cold start with an initial location two screens deep in tab B, with and without the U2 patch.

**Verification:** Every simulator scenario passes on the patched build, and router location, outlet snapshot and native state agree after each step. The runtime global check reports no missing APIs, or the missing ones are polyfilled. The stock run's results are reported to the user. If any patched scenario fails in a way the design cannot absorb, stop and report (Goal Capsule stop conditions).

### U29. Devtools bus and Navigators sync panel

**Goal:** During development, a browser panel shows each window's live navigator tree with router-against-native sync status, so sync bugs are visible while the router is built.

**Requirements:** R99, R100; KTD23

**Dependencies:** U3

**Files:**
- `apps/router/src/plugin/devtools/index.ts` (bus and panel page served by the dev server), `apps/router/src/plugin/devtools/panel/` (TanStack Devtools shell with the Navigators panel)
- `apps/router/src/devtools/client.ts` (app-side event client, `__DEV__`-gated), `apps/router/src/devtools/*.test.ts`
- `apps/router/package.json` (`./devtools` export; `@tanstack/devtools` 0.17.0 and `@tanstack/devtools-event-client` 0.5.1 pinned)

**Approach:**
1. Check first that the event client can connect from Hermes over Nitro UI's `WebSocket`, and choose the transport per KTD23.
2. The client publishes the outlet snapshot, the reconciler's expected native state and the container's actual state after every commit and native change.
3. The panel renders the tree and highlights any outlet whose router and native entries disagree.
4. The plugin option `devtools: true` turns it on.

**Test scenarios:**
- A release build contains no devtools client code.
- A snapshot whose router and native stacks differ is flagged as out of sync in the panel model, and a matching one is not.
- With the sync-lab app running, the panel at `/__nitro-router` updates within one navigation of a push, a swipe-back and a tab switch (browser check).

**Verification:** Tests pass. The panel shows sync-lab's live tree during the U3 matrix, checked in the browser.

### U4. Router runtime and route API

**Goal:** Apps can create a typed router and file routes with nitro-router's API, with TanStack options keeping their meaning.

**Requirements:** R3, R4, R5, R23, R25, R48, R50 (the `Register` interface); KTD7

**Dependencies:** U3

**Files:**
- `apps/router/src/router/createRouter.ts`, `route.ts`, `fileRoute.ts`, `register.ts`, `hooks.ts`, `useSelector.ts`, `Link.tsx`, `augment.ts`
- `apps/router/src/router/*.test.ts(x)`
- `apps/router/test/types/route-api.test-d.ts`

**Approach:**
0. Replace the prototype API that U3 exports from `nitro-router` (outlet tree, reconciler, router factory, polyfill list) with the public API below, keeping the prototype modules as internals.
1. `createRouter` builds on U3's runtime and wires the outlet history.
2. Route classes extend `BaseRoute`/`BaseRootRoute`.
3. `createFileRoute`, `createRootRoute` and `createRootRouteWithContext` mirror react-router's file-route shape.
4. `declare module '@tanstack/router-core'` adds `navigator`, `screen`, `screenOptions`, `presentation`, `middleware` and event options. Behaviour lands in later units.
5. `Register` is declared on `nitro-router`, with `router` and `config` members.
6. Hooks: `useRouter`, `useRouterState`, `useMatch`, `useParams`, `useSearch`, `useLoaderData`, `useLoaderDeps`, `useRouteContext`, `useNavigate`, `useCanGoBack`.
7. `Link` renders a pressable Nitro UI element and navigates on press. Preload comes in U14.
8. Ship built-in native default pending, error and not-found components. `defaultPendingComponent`, `defaultErrorComponent` and `defaultNotFoundComponent` from `getRouter()` override them. R57's stub routes and unmatched deep links need a not-found screen to show.

**Patterns to follow:** `@tanstack/react-router` `src/route.tsx`, `src/fileRoute.ts`, `src/router.ts`; the shapes, not the DOM parts.

**Test scenarios:**
- `createRouter` with a two-route tree navigates and `router.state.location.pathname` updates.
- `createRouter` reports `isServer === false` and never touches `window`.
- `useParams` in a `$id` route returns the parsed param after navigation.
- `validateSearch` with a Standard Schema validator rejects bad search and routes to `errorComponent`.
- Type: `Link to="/notes/$id"` without `params` fails to type-check.
- Type: with params, it passes.
- Type: a `Register`-declared router types `useNavigate()` targets.
- Type: no augmentation leaks into `@tanstack/react-router`, and the package does not depend on it.
- A route with no `notFoundComponent` that throws `notFound()` renders the built-in not-found screen. A router-level `defaultNotFoundComponent` replaces it.

**Verification:** Unit and type tests pass. The sync-lab app runs on U4's API instead of U3's hand-wired runtime.

### U5. Generator plugin

**Goal:** Adding a route file regenerates a typed tree importing from `nitro-router`, configured only from `app.json`.

**Requirements:** R1, R2, R3, R46, R47, R50, R15 (the navigator map); KTD5, KTD6, KTD12

**Dependencies:** U4

**Files:**
- `apps/router/src/plugin/index.ts` (default-exported factory `(ctx, options) => RolldownPlugin`)
- `apps/router/src/plugin/options.ts`, `scan.ts`, `generate.ts`, `rewriteImports.ts`, `footer.ts`, `navigatorMap.ts`
- `apps/router/src/plugin/*.test.ts`, `apps/router/src/plugin/__fixtures__/`

**Approach:**
1. Validate the JSON options with defaults matching TanStack's: `src/routes`, `src/routeTree.gen.ts`, prefix `-`, `platformRoutes: 'notFound'`.
2. In `buildStart`, scan, generate and write the tree. Call `addWatchFile` on the routes folder, and regenerate on `watchChange`.
3. Run the generator with `writeRouteFiles: false`, rewrite imports in the generated tree, and scaffold new empty route files from nitro-router's own template (KTD5).
4. Append the `Register` footer, importing the `getRouter` type from `routerEntry` (default `./router.tsx`) and registering only `router`.
5. Emit the route → navigator map from string literals (KTD12).
6. Resolve `@tanstack/router-core/isServer` to the client build (KTD6).

**Execution note:** Pin generator output with fixture snapshot tests before adding the rewrite, so generator upgrades show up as diffs.

**Patterns to follow:** `@tanstack/router-plugin` `src/core/router-generator-plugin.ts` (lifecycle); `@tanstack/start-plugin-core` `route-tree-footer.ts`.

**Test scenarios:**
- A fixture folder with `__root.tsx`, `_tabs.tsx` (`navigator: 'tabs'`) and `notes/$id.tsx` generates a tree with no `@tanstack/react-router` import anywhere.
- The generated footer declares `Register` with `router` only, importing the type from the configured `routerEntry`.
- Adding a file under the routes folder during watch regenerates the tree.
- Deleting a file during watch regenerates the tree.
- A route file that imports `createFileRoute` from `nitro-router` stays byte-identical after two generation runs, and no watch-triggered regeneration follows.
- A new empty file under the routes folder is scaffolded with a `nitro-router` import.
- `navigator: someVar` fails generation with the file name.
- Unknown option keys fail with the key name.
- Resolving `@tanstack/router-core/isServer` returns the client module.
- Type: the generated navigator map types `screen` options per parent navigator (AE2).

**Verification:** Plugin tests pass. With the plugin listed in sync-lab's `app.json`, adding a route file on the running dev server updates the tree and the editor types.

### U20. Typed env plugin

**Goal:** An app adds `nitro-router/plugin/env` to `app.json` and reads typed, validated public env values through `defineEnv`, with platform-specific env files and dev reloads.

**Requirements:** R74, R75, R76, R77, R78, R79, R80; KTD19

**Dependencies:** U1

**Files:**
- `apps/router/src/plugin/env/index.ts` (default-exported factory `(ctx, options) => RolldownPlugin`), `apps/router/src/plugin/env/loadEnvFiles.ts`, `apps/router/src/plugin/env/validate.ts`
- `apps/router/src/env.ts` (`defineEnv`, exported as `nitro-router/env`)
- `apps/router/package.json` (exports for `./plugin/env` and `./env`), `apps/router/vite.config.ts` (pack entries)
- `apps/router/src/plugin/env/*.test.ts`, `apps/router/src/plugin/env/__fixtures__/`, `apps/router/test/types/env.test-d.ts`

**Approach:**
1. Load env files in Vite's order, `.env` < `.env.local` < `.env.[mode]` < `.env.[mode].local`, then layer `.env.ios` or `.env.android` by `ctx.platform` (with its `.local` variant) on top, then prefixed process variables.
2. Keep only names with the configured prefix (R77).
3. Load the schema module, validate with each Standard Schema validator, and fail with the variable name and message (R79).
4. Inline validated values as literals through a virtual module behind `defineEnv` (R78), and watch every candidate env file (R80).
5. `defineEnv` returns the validated values, typed from the validators' output types.

**Patterns to follow:** Vite's `loadEnv` precedence; router-core's Standard Schema handling in `validateSearch`.

**Test scenarios:**
- With `.env` and `.env.local` both setting a name, the `.env.local` value wins.
- `.env.android` overrides `.env` only in an Android build, for example `10.0.2.2` against `localhost`.
- A process variable overrides every file value.
- An unprefixed variable in `.env` never appears in the bundle output.
- A missing required variable fails the build, naming the variable.
- An invalid URL fails the build with the validator's message.
- A built bundle contains the literal value and no reference to the env file or a runtime lookup. A branch on a false literal is removed.
- Type: `env.NITRO_PUBLIC_API_URL` has the validator's output type, and an undeclared name fails type-checking.
- Watching includes `.env.local` even when that file does not exist yet.

**Verification:** Tests pass. In sync-lab, an env value from `.env.ios` shows on the iOS simulator, and editing it reloads the app with the new value.

### U6. Entry, `__root` and app root

**Goal:** A Nitro UI app needs only `app.json`, `src/router.tsx`, `src/routes/__root.tsx`, route files and a one-line `src/index.tsx`.

**Requirements:** R13 (tree placement), R48, R49, R50, R51, R52, R66, R67

**Dependencies:** U4, U5

**Files:**
- `apps/router/src/entry/index.tsx` (`nitro-router/entry`), `apps/router/src/entry/Root.tsx`
- `apps/router/src/router/rootRoute.ts` (`createRootRouteWithContext`, root navigator default)
- `apps/router/src/plugin/virtualEntry.ts` (virtual module that imports the configured `routerEntry`)
- `apps/router/src/entry/*.test.tsx`, `apps/router/test/types/register.test-d.ts`

**Approach:**
1. The entry imports `polyfills.ts` before anything that loads router-core, then calls `registerApp` with nitro-router's root.
2. The root calls `getRouter()` once and mounts the `NavigationContainer` and reconciler from U3.
3. `__root` renders as the outermost layout. Its component, providers and `<Outlet />` wrap every navigator, and `__root` is a `stack` navigator unless it sets `navigator` (R66).
4. Screen-option components and every screen render inside the `__root` tree and their ancestor layouts (R13).
5. `__root`'s `errorComponent` and `notFoundComponent` back up routes that define none (R67).
6. Launch URL and splash hooks stay no-ops until U15 and U19.

**Patterns to follow:** one-office `apps/web/src/router.tsx` and the tail of its `routeTree.gen.ts`; `@tanstack/react-router` `createRootRouteWithContext`.

**Test scenarios:**
- With `router.tsx` and `__root.tsx`, the root renders the index route inside `__root`'s component.
- A provider rendered by `__root` is readable from a screen and from a `headerRight` component.
- A `presentation: 'modal'` route under a tabs layout is presented on `__root`'s stack, above the tab bar.
- A route with no `notFoundComponent` that throws `notFound()` renders `__root`'s `notFoundComponent`.
- `getRouter` is called exactly once across re-renders.
- Type: `getRouter()`'s `context` must satisfy the root's `RouterContext`, and a missing field fails type-checking.
- Type: `Register['router']` types `Link` targets with no user `declare module`.

**Verification:** sync-lab is converted to the entry-file shape. It boots on the iOS simulator from a one-line `src/index.tsx` and still passes U3's simulator matrix.

### U7. Native navigators and modals


**Goal:** `navigator: 'stack' | 'tabs' | 'split'` layouts render the matching native containers from the route tree, with modals and two-way sync generalized from U3.

**Requirements:** R6, R7, R9, R10, R11, R19 (per-entry), F2; KTD1–KTD4, KTD14

**Dependencies:** U3, U6

**Files:**
- `apps/router/src/native/navigators.tsx`, `Screen.tsx`, `Outlet.tsx`, `modal.ts`
- `apps/router/src/native/*.test.tsx`
- `packages/examples/sync-lab/__tests__/navigators.harness.tsx`

**Approach:**
1. Each navigator layout renders the matching nitro-ui-navigation navigator.
2. Screens are generated from the layout's child routes, with React Navigation screen names set to route ids.
3. Each screen renders its entry's match snapshot (KTD4).
4. `Outlet` resolves the child within native containers.
5. `presentation: 'modal' | 'sheet'` routes go to the nearest root stack (R11), and sheet swipe-down writes back as a native pop of root-stack entries only.
6. Apply cross-outlet navigation rules (KTD14).
7. Route enter and leave lifecycle is per entry (KTD4).

**Test scenarios:**
- Pure: a route tree with `_tabs` (tabs) and `notes` (stack) produces the expected screen lists.
- Pure: a modal entry from inside a tab is placed on the root stack.
- Pure: navigating to a tab route while a modal is up removes the modal entries first.
- Covers AE3: pushing `/notes/42` blurs `/notes` without `onLeave`, and popping fires `onLeave` for `/notes/42` only.
- Simulator: sheet swipe-down updates the location to the screen beneath and removes only the modal entries.
- Simulator: a split layout shows sidebar and detail, and swipe-back in the detail column syncs.
- Simulator: Android-style back at a tab root follows the tab navigator's `backBehavior`, and the router location follows. Rechecked on Android in U16.

**Verification:** Harness and simulator scenarios pass on iOS with generated routes in sync-lab.

### U8. Parallel routes (slots)

**Goal:** Layouts can declare `@name` slots with independent typed routes, stacks, loaders and errors.

**Requirements:** R60, R61, R62, R63, R64, R65, F5, AE11; KTD1, KTD8

**Dependencies:** U7

**Files:**
- `apps/router/src/slots/slotRouter.ts`, `useSlots.ts`, `SlotOutlet.tsx`
- `apps/router/src/plugin/scan.ts`, `apps/router/src/plugin/slots.ts` (slot discovery, per-slot route trees, `default.tsx` rule)
- `apps/router/src/slots/*.test.ts(x)`, `apps/router/test/types/slots.test-d.ts`, `apps/router/src/plugin/__fixtures__/slots/`

**Approach:**
1. The scan treats `@name` folders as slots, not path segments, and emits one typed route tree per slot alongside the main tree.
2. Each slot gets a child `RouterCore` sharing context (KTD8) and an outlet in the history (KTD1).
3. `Route.useSlots()` returns typed slot elements.
4. `navigate`, `useNavigate` and `Link` accept `slot`.
5. Fail generation when a named slot that can be unmatched has no `default.tsx`.

**Test scenarios:**
- Covers AE11: on cold start at `/notes/42`, the player slot shows its `default.tsx`. After navigating the player to `/queue` and the main area to `/settings`, the player still shows `/queue`.
- A loader error in the player slot shows the slot's `errorComponent` while the main area keeps rendering.
- A slow loader in the player slot shows the slot's pending state only.
- A slot without `default.tsx` that can be unmatched fails generation naming the slot folder.
- Navigating a `@player` slot under `_authed` while logged out runs global and `_authed` middleware and redirects, and no slot loader is called.
- Type: `navigate({ to: '/queue', slot: 'player' })` type-checks.
- Type: `navigate({ to: '/notes', slot: 'player' })` fails.
- Simulator: in a split layout with `@sidebar` and `@detail`, each column keeps its own stack and back.

**Verification:** Tests pass. The slot scenarios run in sync-lab on the iOS simulator with the outlet snapshot and native state in agreement.

### U19. Splash: launch layer, intro overlay and video module

**Goal:** A cold start shows a generated static launch layer, then an optional image or video intro, and fades into the first screen once the first navigation and the intro are both done. It never reappears.

**Requirements:** R40, R46 (`splash`), R68, R69, R70, R72 (splash part), F3; KTD17, KTD18

**Dependencies:** U6, U7

**Files:**
- `apps/router/src/splash/SplashOverlay.tsx`, `apps/router/src/splash/latch.ts`, `apps/router/src/splash/*.test.ts(x)`
- `apps/router/src/cli/index.ts` (the `nitro-router` binary), `apps/router/src/cli/splash.ts`, `apps/router/src/cli/templates/` (storyboard, Android theme and drawable templates), `apps/router/src/cli/*.test.ts` with native-file fixtures
- `apps/router/package.json` (`bin`)
- `packages/splash/` (Nitro module: `nitro.json` bare, nitrogen spec for a video view, Swift `AVPlayerLayer` view, Kotlin Media3 view, JS wrapper)

**Approach:**
1. `bunx nitro-router splash` reads the plugin options' `splash` and writes `launch_screen.storyboard`, the Android `Theme.SplashScreen` style, and light and dark assets. It also writes `UILaunchStoryboardName` and the activity theme when missing. The developer commits the output, and the command is idempotent.
2. `nitro-router/entry` calls `Window.showSplashScreen('launch_screen')` before rendering. It hands over to the overlay through `hideSplashScreen()` once the overlay's first frame has committed (KTD17).
3. The overlay renders above every navigator. A cold-start latch decides when it fades: the first router load has settled, and the intro has finished or reached `minDurationMs`, capped by `maxDurationMs`. Under reduced motion with `respectReduceMotion`, the intro is skipped.
4. A video intro uses `packages/splash`, muted with no controls. nitro-router imports it lazily only when `splash.intro.video` is set, and fails with a clear message when the package is not installed.

**Patterns to follow:** nitro-ui-renderer README "Splash screens"; nitro-ui-renderer's module layout for `packages/splash`.

**Test scenarios:**
- The latch fades the overlay only after both the first load settles and the intro ends. Each order of the two events is covered.
- `maxDurationMs` fades the overlay while a loader is still pending, and the first route's pending screen is visible after it.
- A first navigation that redirects to login fades into login, and no protected screen is visible during the fade.
- `router.invalidate()` after the first load never shows the overlay again.
- With reduced motion on and `respectReduceMotion`, the intro is skipped and the overlay fades as soon as the first load settles.
- `splash` writes the storyboard, theme and assets from fixture options, and a second run changes nothing.
- A video intro configured without `packages/splash` installed fails with a message naming the package.
- Simulator: cold start shows the static layer, then the intro, then the first screen with no flash between layers. Logging out and back in never replays it.

**Verification:** Tests pass. Image and video intros run on the iOS simulator in sync-lab, with screenshots of each layer. Android is checked in U16.

### U9. Platform route variants

**Goal:** `.ios` and `.android` route and component files resolve per platform, with type-checked agreement between variants.

**Requirements:** R53, R54, R55, R56, R57, R58, R59, AE9, AE10; KTD5, KTD15

**Dependencies:** U5

**Files:**
- `apps/router/src/plugin/platform.ts` (variant pairing, stubs, `resolveId` suffixes), `apps/router/src/plugin/scan.ts`
- `apps/router/src/plugin/platform.test.ts`, `apps/router/src/plugin/__fixtures__/platform/`
- `apps/router/test/types/platform.test-d.ts`

**Approach:**
1. The scan pairs variant files per route.
2. The virtual tree for `ctx.platform` uses the platform file, then the shared file, then a `notFound()` stub or an error, per `platformRoutes`.
3. The on-disk tree includes both variants for types, plus an assertion that they agree (R55).
4. `resolveId` tries `.<platform>` then the bare path for any app import. Imports of the configured `generatedRouteTree` path resolve to the platform's virtual tree (KTD15).
5. `ctx.platform` undefined (tooling) uses the shared or iOS file for types only.

**Test scenarios:**
- Covers AE9: an iOS-only route yields an Android stub that throws `notFound()`.
- Covers AE9: with `'error'`, generation fails naming the file and both fixes.
- Covers AE10: variants with mismatched param types fail type-checking.
- Variants with different components, loaders and screen options type-check.
- A route with only `.ios` and `.android` files and no shared file builds for both platforms.
- `import Button from './Button'` resolves `Button.android.tsx` in an Android build and `Button.tsx` when no variant exists.
- An Android build's module graph contains no `.ios` route files and no on-disk `routeTree.gen.ts`.

**Verification:** Plugin and type tests pass. Building sync-lab for iOS and Android bundles only that platform's route files.

### U10. Screen options

**Goal:** Routes and layouts set typed native screen options with the stated precedence, from the first frame.

**Requirements:** R8, R12, R13, R14, R15, R16, R17, AE1, AE2

**Dependencies:** U7

**Files:**
- `apps/router/src/native/screenOptions.ts`, `useScreenOptions.ts`
- `apps/router/src/native/screenOptions.test.tsx`, `apps/router/test/types/screen-options.test-d.ts`

**Approach:**
1. Merge layout `screenOptions`, then route `screen` (object, or function of typed params and `loaderData`), then `useScreenOptions` in a layout effect. While a pushed route is pending (R24), `screen` functions run with `loaderData` typed as possibly undefined, and re-run when data commits.
2. Render component-valued options inside the route's match context.
3. Option types come from nitro-ui-navigation's option types, narrowed per parent navigator through U5's map.

**Test scenarios:**
- Covers AE1: the tint from the layout, the title from `screen`, and `headerRight` bound to a counter all appear on the first committed frame.
- Pressing `headerRight` increments the counter.
- A `screen` function receives the parsed `params` and `loaderData`.
- A `headerTitle` component calling `Route.useParams()` reads its own route's params.
- A screen pushed while pending shows the title its `screen` function returns with no `loaderData`, then updates when data commits.
- Covers AE2: `tabBarBadge` on a stack child fails type-checking. `tab: { badge }` on the tab route passes.

**Verification:** Tests pass. AE1 is visually confirmed on the iOS simulator with a screenshot showing no header flicker.

### U11. #933 patch for nitro-ui-navigation

**Goal:** In the example apps, a prevented screen cannot be removed by back button, edge swipe, Android back or sheet dismissal, and router state matches the native stack afterwards.

**Requirements:** R21 (enables), Key Decision on patch-and-upstream; KTD11

**Dependencies:** U3 (U2's patch file exists)

**Files:**
- `patches/nitro-ui-navigation@0.3.0.patch` (extended)
- `packages/examples/sync-lab/__tests__/prevent-remove.harness.tsx`

**Approach:**
1. JS: `createStackNavigator.tsx` reads `usePreventRemoveContext().preventedRoutes`, passes `preventNativeDismiss` to each screen and exports `usePreventRemove`, mirroring React Navigation's `NativeStackView.native.tsx`.
2. Spec: add `preventNativeDismiss: boolean` to `src/specs/NavigationScreen.nitro.ts`. Regenerate with nitrogen and include the generated files in the patch.
3. iOS sheets: set `isModalInPresentation`, and route `presentationControllerDidAttemptToDismiss` to JS.
4. iOS pushed screens: disable the interactive pop gesture, and make the back button ask JS. JS dispatches a pop that runs `beforeRemove`.
5. Android: enable the screen's `OnBackPressedCallback` while prevented, building on `onAndroidBackPress`.

**Test scenarios:**
- iOS: while prevented, the back button does not pop, and a `beforeRemove` listener receives the attempt.
- iOS: while prevented, an edge swipe does not start a pop.
- iOS: while prevented, sheet swipe-down does not dismiss, and the attempt reaches JS.
- iOS: after prevention is lifted, back pops normally, and router state equals the native stack.
- Android: while prevented, system back and predictive back are intercepted, and the attempt reaches JS.

**Verification:** `prevent-remove` harness passes on the iOS simulator. Android cases pass on the emulator.

### U12. Native events

**Goal:** Routes and components receive focus, blur, enter/leave and before-remove events. Transition and tab-press events are typed and documented as not yet firing.

**Requirements:** R18, R19, R20, R21, R22, R29, AE3, AE4; KTD4, KTD10

**Dependencies:** U7, U11

**Files:**
- `apps/router/src/native/events.ts`, `useFocusEffect.ts`, `useIsFocused.ts`, `useBlocker.ts`, `usePreventRemove.ts`
- `apps/router/src/native/events.test.tsx`

**Approach:**
1. `onFocus`/`onBlur` follow the focused top screen per outlet, including tab switches.
2. `onEnter`/`onStay`/`onLeave` follow per-entry lifecycle (KTD4).
3. `onBeforeRemove`, `usePreventRemove` and `useBlocker` set native prevention when the KTD10 opt-in is on. When it is off, they warn in development and do not block.
4. `onTransitionStart`/`End`, `onTabPress` and `onTabLongPress` are typed, documented as not yet firing, and wired when upstream events exist (Open Questions).

**Test scenarios:**
- Covers AE3: push and pop produce the stated focus and leave order.
- Covers AE4: switching tabs fires blur on Notes and focus on Settings, then the reverse, and Notes still shows `/notes/42`.
- `useIsFocused` flips when a screen is covered and uncovered.
- With the opt-in on and the U11 patch, `onBeforeRemove` returning cancel keeps the screen after a swipe attempt, and the router location is unchanged.
- With the opt-in off, `onBeforeRemove` logs one development warning and the pop proceeds.

**Verification:** Tests pass. AE3 and AE4 are confirmed on the iOS simulator.

### U13. Middleware and redirects

**Goal:** Global and route middleware run in order with typed context, and redirects present or reset as requested.

**Requirements:** R30, R31, R32, R33, R34, R35, R36, R49 (`__root` middleware as global middleware), F3, F4, AE6, AE7; KTD10, KTD13

**Dependencies:** U6, U7

**Files:**
- `apps/router/src/middleware/createMiddleware.ts`, `compose.ts`, `redirect.ts`
- `apps/router/src/router/fileRoute.ts` (wrap `beforeLoad`)
- `apps/router/src/middleware/*.test.ts`, `apps/router/test/types/middleware.test-d.ts`

**Approach:**
1. `createMiddleware` builder with `.middleware()` and `.handler()`.
2. Each route's `beforeLoad` wrapper runs that route's middleware, then its own `beforeLoad`. `__root`'s middleware is the global middleware (KTD13).
3. `redirect({ presentation: 'modal' })` presents over the current stack (R36).
4. Default redirects reset stacks and tabs when the KTD10 opt-in is on, and otherwise replace the current entry.
5. Pending UI starts only after middleware and `beforeLoad` resolve, so no protected screen renders before a redirect (F3).
6. With the KTD10 opt-in off, a redirect clears protected entries' snapshots and cached loader data in every outlet (KTD10).

**Test scenarios:**
- `__root` middleware runs once per navigation, before layout middleware, which runs before child middleware, on push and on back navigation.
- Covers AE6: a loader under `_authed` reads `context.user.id` with no null check.
- A middleware that throws `redirect()` stops later middleware and loaders.
- A middleware that throws `notFound()` renders `notFoundComponent`.
- Covers AE7: a modal redirect presents login, and dismissing it leaves the original stack unchanged.
- Covers F4: with the opt-in on, logout resets to `/login`, and back from login reaches no protected screen (simulator).
- With the opt-in off, logout replaces the top entry only, matching the documented behaviour.
- With the opt-in off, swiping back from `/login` after logout never renders the previous user's loader data, in the same tab or another one.
- A middleware slower than `pendingMs` that redirects never shows the protected route's pending screen.

**Verification:** Tests pass. F3 and F4 pass on the iOS simulator in sync-lab with the opt-in on.

### U14. Data loading, pending and preload

**Goal:** TanStack's data features work on device with per-route pending behaviour and press-in and viewport preload.

**Requirements:** R23, R24, R26, R27, R28, F1, AE5; KTD2, KTD4

**Dependencies:** U7, U13

**Files:**
- `apps/router/src/native/pending.ts`, `apps/router/src/router/Link.tsx`, `apps/router/src/router/preload.ts`
- `apps/router/src/native/pending.test.tsx`, `apps/router/src/router/preload.test.tsx`

**Approach:**
1. The reconciler pushes on commit, or at `pendingMs` with `pendingComponent`, honouring `pendingMinMs` and a per-route choice.
2. Loader errors under "wait for data" push the error screen. Under "push first", the pushed screen shows `errorComponent`.
3. `Link` preloads on press-in when intent preload is set.
4. Viewport preload hooks into list item visibility.
5. Going back reuses the entry's cached data under `staleTime` (KTD4).

**Test scenarios:**
- Covers AE5: a 100 ms loader with `pendingMs` 300 pushes once with data, and `pendingComponent` never renders.
- Covers AE5: a 2 s loader pushes at about 300 ms showing `pendingComponent`, then swaps to data.
- A route set to always wait does not push until its loader resolves.
- Press-in on an intent-preload `Link` starts the loader before release.
- Back to a screen within `staleTime` does not call its loader again.
- `ensureQueryData` in a loader with a TanStack Query client in router context returns cached data on the second visit.
- A loader that throws under wait mode pushes the route's `errorComponent`.
- Tapping a wait-mode `Link` twice before its loader resolves pushes the screen once.

**Verification:** Tests pass. F1 runs on the iOS simulator.

### U15. Deep links, native module and CLI

**Goal:** The app opens at the launch URL and handles incoming URLs, building full stacks. nitro-router's native module, base classes and `setup` / `doctor` linking support make that a one-line change per platform.

**Requirements:** R37, R38, R39, R46 (`linking`), R71, R72 (linking part), R73, R89, R90, F3, AE8; KTD10, KTD18

**Dependencies:** U13, U19 (CLI scaffold)

**Files:**
- `apps/router/nitro.json`, `apps/router/src/specs/IncomingUrls.nitro.ts` (nitrogen spec: initial URL, URL events), generated nitrogen output
- `apps/router/ios/NitroRouterSceneDelegate.swift`, `apps/router/ios/HybridIncomingUrls.swift`, `apps/router/Package.swift` (or the podspec Nitro UI's prepare expects)
- `apps/router/android/src/main/java/.../NitroRouterActivity.kt`, `.../HybridIncomingUrls.kt`
- `apps/router/src/linking/linking.ts`, `buildStack.ts`, `apps/router/src/linking/*.test.ts`
- `apps/router/src/cli/setup.ts` and `apps/router/src/cli/doctor.ts` (linking edits), `apps/router/src/cli/*.test.ts` with native-file fixtures

**Approach:**
1. `NitroRouterSceneDelegate` subclasses `NitroUISceneDelegate`. It reads connection-option URLs and user activities on connect, and handles `scene(_:openURLContexts:)` and `scene(_:continue:)`, calling `super` in each case.
2. `NitroRouterActivity` subclasses `NitroActivity`. It reads the launch intent in `onCreate` and handles `onNewIntent`, calling `super`.
3. Both base classes forward URLs to the Nitro module. The module buffers the launch URL until JS asks for it, then emits later URLs as events.
4. `setup` switches `MainActivity` and `SceneDelegate` to those base classes. From the plugin options' `linking` it writes URL schemes to Info.plist, associated domains to the entitlements, and Android intent filters, with `autoVerify` for app links.
5. `doctor` reports any drift between the options and the native files. Both commands are idempotent and touch only these entries (R73).
6. Every URL from any source enters through `router.openUrl(url, { source })` (R89). It is filtered by the `linking` prefixes and `createRouter`'s `linking.filter`, passed through `rewrite` (R38), matched, and stack-built. `source` rides in location state. On cold start, the launch URL is the native one or `linking.getInitialUrl()`'s, and the splash waits for it with a timeout (R90).
7. Cold start hydrates the outlet tree, and so the `NavigationContainer` `initialState`, with the target's parent entries. Hydration happens only after the target navigation commits, including `__root` and route middleware and `beforeLoad`, with no redirect or `notFound`. On a redirect, the stack starts at the redirect target and the parents are discarded.
8. Deep links while running build the stack: KTD14 for the outlet, and a keyed reset when the KTD10 opt-in is on.

**Patterns to follow:** nitro-ui-renderer's own Nitro module layout (`nitro.json`, `nitrogen/`, `Sources/`, `android/`); the template app's `MainActivity` and `SceneDelegate`.

**Test scenarios:**
- A URL outside the `linking` prefixes is ignored.
- `linking.filter` returning false for `/auth/callback` leaves the current screen unchanged.
- `openUrl(url, { source: 'notification' })` exposes `source` to middleware and `onEnter`.
- A `getInitialUrl` that resolves after 200 ms opens its URL on cold start, and one that never resolves falls back to the initial route after the timeout.
- A `createRouter` `rewrite` maps `myapp://n/42` to `/notes/42`.
- Covers AE8: while on Settings, an incoming `myapp://notes/42` activates Notes with `/notes` beneath `/notes/42`, and back returns to `/notes` (simulator, opt-in on).
- Covers F3: a logged-out cold start at `myapp://notes/42` shows login first, and no protected screen renders (simulator).
- With the opt-in off, a logged-out cold start at `myapp://notes/42` leaves `/login` as the only entry, and the `/notes` loader is never called.
- `setup` on the template's native files switches both base classes and adds the scheme, domain and intent filter. A second run changes nothing.
- `doctor` reports a scheme in the options that is missing from Info.plist, and reports nothing after `setup`.
- An unmatched deep link renders `__root`'s `notFoundComponent` (R67).

**Verification:** Tests pass. AE8 and F3 pass on the iOS simulator, with sync-lab adopting the base classes through `setup`. Custom-scheme launch is confirmed on Android in U16.

### U28. Router test harness (`nitro-router/testing`)

**Goal:** Tests can render a routed app on a real simulator or emulator and assert router and native agreement in one call.

**Requirements:** R81 (`testing`), R98; KTD20

**Dependencies:** U7

**Files:**
- `apps/router/src/testing/index.ts` (`renderRouter`, helpers), `apps/router/src/testing/expectInSync.ts`
- `apps/router/package.json` (`./testing` export, `nitro-ui-harness` optional peer)
- `packages/examples/sync-lab/__tests__/testing.harness.tsx`

**Approach:** `renderRouter` mounts nitro-router's root with a given route tree, initial URL and context in nitro-ui-harness. `expectInSync` compares the outlet snapshot with the container's root state and with the native hosts' visible top screens, read through a native inspection call. U3's harness could assert only JS state. `nativeBack`, `swipeBack({ cancel })`, `dismissSheet`, `switchTab`, `openUrl`, `killAndRestore` and `setAppState` drive the real OS paths where the harness allows. Later units' harness tests use these helpers. sync-lab's existing harness tests move onto them where that simplifies them.

**Test scenarios:**
- `renderRouter` with an initial URL two screens deep shows that stack, and `expectInSync` passes.
- `expectInSync` fails with a readable diff when a native pop is withheld from the router.
- `swipeBack({ cancel: true })` leaves location and stack unchanged.
- `killAndRestore` relaunches the app with OS-saved state (used by U23).

**Verification:** The harness test passes on the iOS simulator.

### U21. App lifecycle state

**Goal:** Apps read app state per window through `nitro-router/state`, and TanStack Query refetches on foreground without extra wiring.

**Requirements:** R81 (`state`), R85, R86; KTD22

**Dependencies:** U7, U15

**Files:**
- `apps/router/src/state/index.ts` (`useAppState`, `useAppStateEffect`, `useScreenActive`), `apps/router/src/state/focusManager.ts`
- `apps/router/ios/NitroRouterSceneDelegate.swift`, `apps/router/android/.../NitroRouterActivity.kt` (lifecycle forwarding), the nitrogen spec
- `apps/router/src/state/*.test.ts(x)`, `packages/examples/sync-lab/__tests__/app-state.harness.tsx`

**Approach:** The base classes forward `sceneWillEnterForeground`, `sceneDidBecomeActive`, `sceneWillResignActive` and `sceneDidEnterBackground` on iOS, and an Activity lifecycle observer on Android, calling `super`, to the module per window. The router emits `onAppStateChange`. `useScreenActive` is focused and active together. When the context holds `queryClient`, the router wires TanStack Query's `focusManager` to app state.

**Test scenarios:**
- Backgrounding the app moves `useAppState` from `active` through `inactive` to `background`, and foregrounding reverses it.
- `useScreenActive` is false for a blurred screen while the app is active, and false for the focused screen while backgrounded.
- With `queryClient` in context, a stale query refetches when the app returns to `active`.
- `router.subscribe('onAppStateChange')` receives each transition once.

**Verification:** Tests and the harness pass on the iOS simulator. Android is checked in U16.

### U22. Status bar and orientation per screen

**Goal:** Screens set their status bar and request an orientation through screen options, applied by nitro-ui-navigation's patched screen controllers.

**Requirements:** R87, R88; KTD11

**Dependencies:** U10, U11

**Files:**
- `patches/nitro-ui-navigation@0.3.0.patch` (extended; includes regenerated nitrogen files)
- `apps/router/src/native/screenOptions.ts` (option types and `defaultScreenOptions`)
- `packages/examples/sync-lab/__tests__/status-orientation.harness.tsx`

**Approach:**
1. In the patched screen controllers on iOS, implement `preferredStatusBarStyle`, `prefersStatusBarHidden` and `supportedInterfaceOrientations`. Container controllers forward them from the visible child (`childForStatusBarStyle`, `childForStatusBarHidden`). On change, call `setNeedsStatusBarAppearanceUpdate()`, `setNeedsUpdateOfSupportedInterfaceOrientations()` and `requestGeometryUpdate`.
2. On Android, set `isAppearanceLightStatusBars`, hide or show `statusBars()`, and set `requestedOrientation` on focus, restoring each on blur.
3. nitro-router merges `defaultScreenOptions` beneath layout `screenOptions`. The docs carry R88's caveats.

**Test scenarios:**
- A screen with `statusBarStyle: 'light'` pushed over a `'dark'` one switches the bar, and popping restores it.
- `useScreenOptions({ statusBarHidden: true })` hides the bar on the next frame.
- A `landscape` screen rotates the simulator's interface, and popping returns to portrait.
- Switching tabs applies the target tab's top screen's options.

**Verification:** The harness passes on the iOS simulator, with screenshots. Android is checked in U16. These changes join the upstream PRs in U18.

### U23. Navigation state restoration

**Goal:** An app killed by the OS reopens where the user left it, across every navigator. A user swipe-kill starts fresh.

**Requirements:** R82, R83, R84; KTD21

**Dependencies:** U8, U15, U21

**Files:**
- `apps/router/src/restore/snapshot.ts`, `apps/router/src/restore/replay.ts`, `apps/router/src/restore/*.test.ts`
- `apps/router/ios/NitroRouterSceneDelegate.swift` (`stateRestorationActivity(for:)`, `session.stateRestorationActivity`), `apps/router/android/.../NitroRouterActivity.kt` (`onSaveInstanceState`, `savedInstanceState`)
- `packages/examples/sync-lab/__tests__/restore.harness.tsx`

**Approach:** Follows KTD21. `restore: false` routes and their descendants are cut from the snapshot at their parent. Snapshots older than `maxAgeMs` are ignored. A launch URL from any source wins over restored state (R84).

**Test scenarios:**
- Restoring a snapshot of two tabs with deep stacks and an open slot rebuilds every outlet and focuses the saved tab.
- A snapshot with a `restore: false` detail restores up to its parent.
- A snapshot older than `maxAgeMs` is ignored.
- A restored protected stack while logged out redirects to login, and no protected screen renders.
- A cold start with both a deep link and saved state opens the deep link.
- Harness: `killAndRestore` after an OS kill restores the stack. A relaunch with no saved state starts at the initial route.

**Verification:** Tests and the harness pass on the iOS simulator. Android's saved-instance path is checked in U16 with "Don't keep activities".

### U24. Shortcuts and Handoff

**Goal:** Home-screen shortcuts and Handoff or Spotlight continuations open typed routes through `openUrl`.

**Requirements:** R81 (`activity`), R89, R91, R94, R95 (shortcut entries)

**Dependencies:** U15

**Files:**
- `apps/router/src/activity/shortcuts.ts`, `apps/router/src/activity/userActivity.ts`, `apps/router/src/activity/index.ts`
- Native module and base classes: `windowScene(_:performActionFor:)`, `connectionOptions.shortcutItem`, `UIApplication.shortcutItems`, `scene(_:continue:)`; Android `ShortcutManagerCompat` and the shortcut intent in `onCreate` / `onNewIntent`
- `apps/router/src/cli/setup.ts` (Info.plist `UIApplicationShortcutItems`, Android `shortcuts.xml`), tests with native-file fixtures
- `apps/router/src/activity/*.test.ts`, `packages/examples/sync-lab/__tests__/shortcuts.harness.tsx`

**Approach:** Static shortcuts are written by `setup` from plugin options. `setShortcuts` and `clearShortcuts` set dynamic ones, with each `to` and `params` checked against the route tree's types. Taps and continuations call `openUrl` with `source` set to `'shortcut'` or `'handoff'`. `useUserActivity` sets the focused screen's `NSUserActivity` and clears it on blur.

**Test scenarios:**
- Type: `setShortcuts([{ to: '/notes/$id' }])` without `params` fails type-checking.
- `setup` writes static shortcuts to Info.plist and `shortcuts.xml`, and a second run changes nothing.
- A shortcut tap on cold start and while running opens its route, with `source: 'shortcut'` visible to middleware.
- A screen with `useUserActivity` publishes an activity whose continuation URL opens that route.

**Verification:** Tests pass. A shortcut launch works on the iOS simulator through the device tools.

### U25. Widgets and Live Activities

**Goal:** Apps feed native widgets and Live Activities from JS, and their taps open typed routes.

**Requirements:** R81 (`activity`), R92, R93, R95 (App Group, Live Activity, widget receiver)

**Dependencies:** U15, U19

**Files:**
- `apps/router/src/activity/widgets.ts`, `apps/router/src/activity/liveActivity.ts`
- Native module: App Group `UserDefaults` / `SharedPreferences`, `WidgetCenter.reloadTimelines` / `AppWidgetManager` updates, ActivityKit with a generic JSON content state, Android Live Update and ongoing-notification fallback
- `apps/router/src/cli/setup.ts` (App Group entitlement, `NSSupportsLiveActivities`, widget receiver metadata)
- `apps/router/src/activity/*.test.ts`, a sample SwiftUI widget extension and Live Activity in sync-lab (example only, app-owned)

**Approach:** `setWidgetData` and `reloadWidgets` wrap shared storage and the OS reload APIs. `widgetUrl` builds a typed URL from `to` and `params`. `LiveActivity.start` returns a handle whose `update` and `end` map to ActivityKit, and to a progress-style notification on Android 16 with an ongoing notification before it. Widget and Live Activity taps arrive as URLs, through `openUrl` with `source` set to `'widget'` or `'liveActivity'`.

**Test scenarios:**
- `setWidgetData('today', {...})` is readable from the App Group container, and `reloadWidgets` triggers a timeline reload.
- Type: `widgetUrl({ to: '/notes/$id', params: { id: '42' } })` type-checks, and a wrong param fails.
- `LiveActivity.start` shows a Live Activity on the simulator. `update` changes its state, `end` removes it, and tapping it opens the given URL.
- `setup` writes the App Group and `NSSupportsLiveActivities`, idempotently.

**Verification:** Tests pass. The sample widget and Live Activity work on the iOS simulator, with screenshots. Android Live Updates are checked in U16.

### U26. Multi-window

**Goal:** On iPad and Android multi-window, each window runs its own router, and apps can open a route in a new window.

**Requirements:** R81 (`openWindow`, `useWindow`), R95 (multi-scene flag), R96; KTD22

**Dependencies:** U6, U15, U21, U23

**Files:**
- `apps/router/src/window/openWindow.ts`, `apps/router/src/window/useWindow.ts`, `apps/router/src/entry/Root.tsx` (one root per `Application.registerRoot` scene)
- Native module: `requestSceneSessionActivation` with an `NSUserActivity` URL; Android `FLAG_ACTIVITY_NEW_DOCUMENT | FLAG_ACTIVITY_MULTIPLE_TASK` with `FLAG_ACTIVITY_LAUNCH_ADJACENT`
- `apps/router/src/cli/setup.ts` (`UIApplicationSupportsMultipleScenes` when `multiWindow: true`)
- `apps/router/src/window/*.test.ts`

**Approach:** The root calls `getRouter()` once per scene, so each window has its own history, restoration snapshot and app state, while module-scope singletons are shared. `openWindow` falls back to `navigate` where multi-window is unsupported.

**Test scenarios:**
- Two scenes hold independent locations, and navigating in one leaves the other unchanged.
- `useWindow()` reports `isPrimary` true only in the first scene.
- `openWindow({ to: '/notes/$id', params })` opens a second scene at that route on an iPad simulator, and falls back to navigating on iPhone.
- A shared `QueryClient` serves cached data to both windows.

**Verification:** Tests pass. Two windows run side by side on an iPad simulator.

### U27. Android predictive back

**Goal:** Android plays the predictive-back peek for every back gesture unless removal is prevented, and a cancelled gesture changes nothing.

**Requirements:** R97

**Dependencies:** U11, U12

**Files:**
- `patches/nitro-ui-navigation@0.3.0.patch` (enable the screen's `OnBackPressedCallback` only while prevented, building on `androidBackTransitions.ts`)
- `packages/examples/sync-lab/__tests__/predictive-back.harness.tsx`

**Test scenarios:**
- A back gesture started then cancelled leaves router location and native stack unchanged, and `expectInSync` passes.
- A back gesture started then completed pops one screen and syncs.
- While prevented, the gesture shows no peek and the attempt reaches `onBeforeRemove`.

**Verification:** The harness passes on the Android emulator.

### U30. Devtools panels and on-device overlay

**Goal:** The remaining devtools panels and the on-device URL overlay are available in development.

**Requirements:** R101, R102, R103, R104; KTD23

**Dependencies:** U29, U8, U13, U15, U20, U23

**Files:** `apps/router/src/plugin/devtools/panel/` (Routes, Matches, Timeline, Linking, Actions, Env panels), `apps/router/src/devtools/overlay.tsx`, `apps/router/src/devtools/*.test.ts`

**Approach:**
- The Routes panel reads the plugin's scan, including variants, slots and navigators.
- The Timeline panel records router events with timings and `source`.
- The Linking and Actions panels send commands back over the bus to `openUrl`, `invalidate`, reset, `killAndRestore` and the app-state controls.
- The Env panel lists the public values and their source files.
- The overlay is toggled from the panel.

**Test scenarios:**
- A Linking-panel URL sent as a notification arrives at `openUrl` with `source: 'notification'`.
- A simulated cold-start link relaunches the app at that URL.
- The Timeline shows a redirect with its middleware timing.
- The overlay shows the current URL and breadcrumb after a push.

**Verification:** Each panel is checked against sync-lab in the browser, with screenshots.

### U31. Native UI foundation and hosting-cost spike

**Goal:** Native UI components have a shared Nitro view base, the platform-prop and platform-import build rules, and a measured choice of toolkit per component.

**Requirements:** R105, R107, R108, R113, R114; KTD24

**Dependencies:** U5, U7, U9

**Files:**
- `apps/router/src/ui/base/`, `apps/router/ios/ui/`, `apps/router/android/ui/` (Nitro view base and hosting adapters)
- `apps/router/src/plugin/ui/stripPlatformProps.ts`, `apps/router/src/plugin/ui/platformImportGuard.ts`, tests with fixtures
- `apps/router/src/ui/layout.tsx` (layout aliases), `apps/router/src/ui/lint/` (optional main-name rule)

**Approach:**
1. Measure creation and layout time for a SwiftUI and a Compose control: standalone, then in 100 `List` cells, against UIKit and Material View equivalents. Record which components must fall back.
2. Build the Nitro view base that sizes hosted content through Yoga.
3. Add the bundler transforms that drop the other platform's prop object and fail the build on a leaked platform-only import, naming the file.
4. Add the layout aliases over `View` and `List`.

**Test scenarios:**
- An Android build of a file passing `ios={{ ... }}` contains no `ios` prop object.
- A `nitro-router/ui/ios` import in a shared file that is not behind `Platform.OS` fails the Android build and names the file.
- The same import behind `Platform.OS === 'ios'` builds for Android with the import removed.
- A hosted control inside a Nitro `View` row takes its intrinsic size from Yoga.

**Verification:** Tests pass. The measurements are reported, and the toolkit per component is recorded in the run report.

### U32. Router-integrated UI: Button, Menu, ContextMenu, SegmentedControl, bar items

**Goal:** The components the router itself relies on ship first, with typed route targets and native bar items.

**Requirements:** R106 (Button, Menu, ContextMenu, SegmentedControl), R109, R110

**Dependencies:** U31, U10, U14

**Files:** `apps/router/src/ui/Button.tsx`, `Menu.tsx`, `ContextMenu.tsx`, `SegmentedControl.tsx`, native views, `apps/router/src/native/screenOptions.ts` (`headerRightItems`, bottom toolbar), tests and `apps/router/test/types/ui.test-d.ts`

**Test scenarios:**
- Type: `<Button to="/notes/$id" />` without `params` fails, and with `params` passes.
- Press-in on a `to` Button starts the target's loader before release.
- A Menu item with `to` navigates and closes the menu.
- The `IconButton` alias renders the same component as Button, showing only the icon.
- `headerRightItems` renders native bar buttons, and one with `menu` opens a native menu (simulator screenshot, including iOS 26 glass).

**Verification:** Tests pass. Simulator screenshots on iOS; Android is checked in U16.

### U33. Shared controls

**Goal:** Switch, Slider, Picker, DatePicker, ProgressView, Alert, ActionSheet, BottomSheet, TextField and SearchBar ship with their aliases.

**Requirements:** R106 (these components), R108

**Dependencies:** U31

**Files:** one module per component under `apps/router/src/ui/`, native views, tests

**Test scenarios:**
- Each component renders on iOS under its main name and both aliases.
- Controlled value changes round-trip through `onChange` (Switch, Slider, Picker, SegmentedControl, DatePicker, TextField).
- `TextField secure` renders a secure field, and SearchBar `docked` renders the docked Android variant.
- Alert and ActionSheet resolve with the chosen action, and BottomSheet dismissal reports it.

**Verification:** Tests pass. Each component is shown on the iOS simulator, with screenshots.

### U34. Remaining shared set and layout aliases

**Goal:** Divider, Icon, Label, Pager, Form, Section and ListItem complete the shared set.

**Requirements:** R106 (these components), R114

**Dependencies:** U31

**Files:** one module per component under `apps/router/src/ui/`, tests

**Test scenarios:**
- `Icon icon={{ ios: 'house', android: homeIcon }}` renders the platform's icon.
- Pager swipes between pages and reports the index.
- Form with Sections and ListItems renders grouped rows.

**Verification:** Tests pass, with iOS simulator screenshots.

### U35. iOS-only components

**Goal:** ColorPicker, Gauge, ControlGroup, DisclosureGroup, Popover, SwipeActions and Overlay ship in `nitro-router/ui/ios`.

**Requirements:** R111, R113

**Dependencies:** U31

**Files:** `apps/router/src/ui/ios/`, native views, tests

**Test scenarios:**
- Each component renders on the iOS simulator.
- SwipeActions on a List row reveals its actions and reports the chosen one.
- Importing any of them in a shared file outside `Platform.OS` fails the Android build.

**Verification:** Tests pass, with screenshots.

### U36. Android-only components

**Goal:** The Material set ships in `nitro-router/ui/android`: Badge, BadgedBox, Card, Chip, Checkbox, RadioButton, FloatingActionButton, Snackbar, Tooltip, ToggleButton, SplitButtonLayout, Surface, Carousel and MaterialTheme.

**Requirements:** R112, R113

**Dependencies:** U31

**Files:** `apps/router/src/ui/android/`, native views, tests

**Test scenarios:**
- Each component renders on the Android emulator.
- MaterialTheme colors and shapes apply to Card and Chip.
- Importing any of them in a shared file outside `Platform.OS` fails the iOS build.

**Verification:** Tests pass, with emulator screenshots.

### U37. Part-3 review residuals

**Goal:** The review findings part 3 left unapplied are fixed, so later units build on a correct blocker and splash.

**Requirements:** R21 (removal prevention), R29 (`useBlocker`), R18 (focus events), R40 and R70 (splash)

**Dependencies:** U12, U19

**Files:** `apps/router/src/native/events.ts`, `apps/router/src/native/screenEvents.tsx`, `apps/router/src/splash/*`, `packages/splash/` (iOS player), `apps/router/src/plugin/generate.ts` and `apps/router/src/plugin/slots.ts`, with tests

**Approach:**
1. A blocked back gesture that is approved later removes the screen it was attempted on, by native key. If that screen is gone or no longer on top, the approval is dropped.
2. A throwing `onFocus` or `onBlur` hook is reported and does not stop later listeners.
3. The iOS video intro reports its end when playback fails, and a failed `@nitro-router/splash` load falls back to the static layer with a development warning.
4. Break the circular import between `generate.ts` and `slots.ts`, and merge the duplicated path helpers.
5. Add the missing tests: the router's `usePreventRemove` and `useBlocker`, `redirect()` state merging, and `parseSplash` validation.

**Test scenarios:**
- A back attempt blocked on screen B, approved after the user pushed screen C, leaves C in place and keeps B.
- Two `onFocus` listeners where the first throws: the second still runs.
- A video file that fails to play fades the overlay at the static-layer cap.
- `parseSplash` rejects an intro without `maxDurationMs` with the field name.

**Verification:** Tests pass. The blocked-back scenario passes on the iOS simulator.

### U38. Part-4 review residuals

**Goal:** The two P1 bugs and four P2 findings part 4's review left open are fixed.

**Requirements:** R72 (`setup` touches only its own entries), R37 and R89 (incoming URLs), R21 (removal prevention), R82–R84 (restoration), R40 (splash)

**Dependencies:** U15, U23, U37

**Files:** `apps/router/src/cli/linking.ts` and its tests, `apps/router/android/.../HybridIncomingUrls.kt` and the iOS URL store, `apps/router/src/native/screenEvents.tsx`, `apps/router/src/restore/snapshot.ts`, `apps/router/src/splash/SplashOverlay.tsx`

**Approach:**
1. `setup` records which `applinks:` domains, schemes and intent filters it wrote, and replaces only those. Entries the developer added by hand stay.
2. The native URL store resets when a fresh activity or scene starts, so reopening a surviving process never replays the old launch URL. This also covers the Android case where a URL sent shortly after launch landed on home.
3. A late `proceed()` on a blocked `history.go(-n)` removes all `n` screens it was attempted for, when they are still on top.
4. A `restore: false` route is cut from the snapshot even when it is the first screen of its stack.
5. The splash waits for the restore replay to finish, and replay pushes without animation, so the user never sees or taps screens mid-replay.
6. Add `setup` tests for a self-closing `MainActivity`, a custom base class, and an empty `linking`.

**Test scenarios:**
- `setup` keeps a hand-added `applinks:example.org` while updating its own domain.
- Reopening the app after backgrounding, with the process alive, does not replay the launch deep link (Android and iOS).
- A blocked `go(-2)` approved later pops both screens.
- A stack whose first screen is `restore: false` restores up to its parent.
- During a restore replay the splash stays up until the last outlet is rebuilt.

**Verification:** Tests pass. The launch-URL replay and restore-under-splash scenarios pass on the iOS simulator and the Android emulator.

### U39. i18n core port and build plugin

**Goal:** `nitro-router/plugin/i18n` extracts, checks and rewrites source-first messages in a Nitro UI build, with lazy per-locale catalogs.

**Requirements:** R116, R117, R118, R119; KTD25

**Dependencies:** U5

**Files:**
- `apps/router/src/i18n/core/`, `apps/router/src/i18n/extract/` (ported from rosa `src/lib/i18n/core` and `extract`, with their proof tests)
- `apps/router/src/plugin/i18n/index.ts` (Rolldown coordinator), `apps/router/src/plugin/i18n/virtualConfig.ts`
- `patches/gettext-parser@10.0.0.patch` and root `patchedDependencies`
- `apps/router/package.json` (`./plugin/i18n` and `./i18n` exports), tests and fixtures

**Approach:**
1. Port `core/` and `extract/` unchanged, along with rosa's core proof tests.
2. Replace the Vite coordinator (module graph, environments, logger) with Rolldown hooks: scan at `buildStart`, watch sources and catalogs with `addWatchFile`, and fail production builds on catalog drift as rosa's plugin does.
3. Serve a virtual config module with one lazy `import()` loader per locale. A non-source catalog is projected over the English records, so one loaded catalog is self-sufficient.

**Patterns to follow:** rosa `src/lib/i18n/vite/` and `README.md`.

**Test scenarios:**
- A source file with `t('Hello {name}', { name })` produces a PO entry whose id matches rosa's digest for that string.
- A production bundle contains `t.id("<id>")` and not the English literal.
- A missing Spanish entry renders the formatted English source.
- Editing a catalog during the dev server reloads the app with the new text.
- A catalog whose ICU arguments disagree with the source fails the production build, naming the message.

**Verification:** Tests pass, including the ported proof tests. A sync-lab release bundle shows rewritten ids.

### U40. i18n hooks, option-function `t`, locale switch and native locale

**Goal:** Components translate through `useT()` and `useLocale()`, option functions through `{ t }`, and switching locale retitles the app in place and follows the OS per-app language.

**Requirements:** R121, R122, R123, R124, F6, AE13; KTD25

**Dependencies:** U39, U6, U10, U15

**Files:**
- `apps/router/src/i18n/runtime/translator.ts` (rosa's translator object), `apps/router/src/i18n/react.ts` (provider, `useT`, `useLocale`), `apps/router/src/native/screenOptions.tsx` (pass `{ t }` and re-run on locale change)
- nitro-router's native module (read and write the per-app language on iOS and Android 13+, with app storage on older Android)
- `apps/router/src/cli/setup.ts` (`locales_config.xml`, `CFBundleLocalizations`, optional `InfoPlist.strings` and `strings.xml`)
- `apps/router/src/plugin/footer.ts` (register `locales` for typing), tests and `apps/router/test/types/i18n.test-d.ts`

**Approach:**
1. Start-up reads the OS per-app language and loads that catalog before the splash fades. nitro-router's root renders the translation provider above every navigator.
2. `setLocale` follows KTD25.
3. The screen, tab and `screenOptions` functions receive `{ t }`, plus `{ theme }` once U42 lands, and re-run when the locale changes.
4. `setup` writes the locale lists.

**Test scenarios:**
- Covers AE13: `setLocale('es')` retitles the header and tab, re-renders `useT()` screens in Spanish, keeps the stack, and does not reload (simulator).
- A locale switch re-runs `tab` and `screen` functions but not loaders.
- `useLocale()` returns the current locale and updates after `setLocale`.
- Type: `setLocale('fr')` fails type-checking when `locales` is `['en', 'es']`.
- Changing the app's language in OS settings opens the app in that language on the next start (Android 13+ emulator and iOS simulator).
- `setup` writes `locales_config.xml` and `CFBundleLocalizations` idempotently.

**Verification:** Tests pass. AE13 passes on the iOS simulator and the Android emulator.

### U41. i18n extractor roots, CLI and Intl check

**Goal:** `useT()` results and the `{ t }` option-function argument are extracted and rewritten, the catalog CLI works, and Hermes `Intl` is proven on both platforms.

**Requirements:** R120, R125, R126, AE12

**Dependencies:** U39, U40

**Files:** `apps/router/src/i18n/extract/bindings.ts` (new root), `apps/router/src/cli/i18n.ts` (`extract`, `check`, `translate --provider`), extractor fixtures, `packages/examples/sync-lab/__tests__/intl.harness.tsx`

**Approach:** Add a binding root for the `{ t }` parameter of `screen`, `tab` and `screenOptions` functions (destructured, or by member access on the argument), beside rosa's `useT()` root. Port rosa's CLI onto the `nitro-router` binary.

**Test scenarios:**
- Covers AE12: `useT()`, `tab: ({ t }) => …`, `screen: (args) => ({ title: args.t('…') })` and `screenOptions: ({ t }) => …` are all extracted and rewritten to `t.id` in a production fixture build.
- A `t` from an unrelated function named `t` is not extracted.
- `i18n check` reports drift without writing, and `extract` adds empty entries for new locales.
- Harness on Android and iOS: `Intl.PluralRules`, `Intl.RelativeTimeFormat` and `Intl.DateTimeFormat` format a sample in `en` and `es`.

**Verification:** Tests pass, and the Intl harness passes on the iOS simulator and the Android emulator.

### U42. Theming

**Goal:** Apps define one typed theme that native bars, tabs, nitro-router UI and the splash all use, with a persisted light, dark or system choice.

**Requirements:** R127, R128, R129, R130, R131, R132, AE14; KTD26

**Dependencies:** U5, U6, U10, U22

**Files:**
- `apps/router/src/theme/defineTheme.ts`, `apps/router/src/theme/useTheme.ts`, `apps/router/src/theme/native.ts`
- `apps/router/src/plugin/footer.ts` (theme registration), `apps/router/src/plugin/theme.ts` (per-platform colour resolution)
- `patches/nitro-ui-navigation@0.3.0.patch` (bar and tab appearance options, if missing)
- tests and `apps/router/test/types/theme.test-d.ts`

**Approach:** Follows KTD26. Route option functions receive `{ theme }`, and components use `useTheme()`. Nothing is placed in router context. U31–U36 read the theme for `MaterialTheme` and iOS tint, and the splash options may reference theme colours.

**Test scenarios:**
- Covers AE14: `useTheme().tokens.spacing.md` type-checks with no `declare module`, and an undeclared token fails.
- A per-platform `primary` colour tints the iOS header with `systemBlue` and the Android top bar with the Material primary colour.
- `setColorScheme('dark')` switches bars, tabs and screens to dark at once and persists across a relaunch, and `'system'` follows the OS again.
- Android `dynamicColor: true` takes the system palette on the emulator.

**Verification:** Tests pass. Light, dark and dynamic-colour screenshots on the iOS simulator and the Android emulator.

### U43. Notifications native setup and API

**Goal:** Apps request permission, receive push tokens (APNs, and FCM when configured), and schedule typed local notifications on both platforms.

**Requirements:** R133, R134, R135, R136; KTD27

**Dependencies:** U15, U19, U21

**Files:**
- `apps/router/src/plugin/notifications.ts` (options), `apps/router/src/notifications/index.ts` (`requestPermission`, `getPushToken`, `onTokenChange`, `schedule`, `cancel`, `setBadge`)
- nitro-router's native module: `NitroRouterAppDelegate` and the notification-center delegate on iOS, the FirebaseMessagingService and channels on Android, and a nitrogen spec
- `apps/router/src/cli/setup.ts` and `doctor.ts` (entitlement, background mode, app-delegate base class, `POST_NOTIFICATIONS`, channels, google-services wiring), with native-file fixtures
- tests and `apps/router/test/types/notifications.test-d.ts`

**Approach:**
1. `setup` follows R134 and switches the app delegate to `NitroRouterAppDelegate` in one line.
2. The JS API wraps the native module.
3. `schedule` builds the URL from `to` and `params` through the router's path builder, and stores it in the payload.

**Test scenarios:**
- Type: `schedule({ to: '/notes/$id' })` without `params` fails type-checking.
- `setup` writes the iOS entitlement, background mode and delegate change, and the Android permission, channels and google-services wiring, all idempotently. `doctor` reports a missing `google-services.json` with FCM on.
- `requestPermission` resolves `granted` after the simulator and emulator permission prompts are accepted.
- `getPushToken` returns an APNs token on the iOS simulator. On the Android emulator with Google Play services it returns an FCM token, and without FCM configured it reports push unavailable.
- A `{ seconds: 5 }` local notification appears on both platforms, and `cancel` removes a pending one.

**Verification:** Tests pass. Each scenario passes on the iOS simulator and the Android emulator through the device tools.

### U44. Notification routing, per-route option, testing and devtools

**Goal:** Tapping a notification, cold or warm, opens its route through the deep-link pipeline, and routes decide how foreground notifications show.

**Requirements:** R137, R138, R139, R140, R141, R142, F7, AE15, AE16; KTD27

**Dependencies:** U43, U13, U28, U30

**Files:** `apps/router/src/notifications/routing.ts`, `apps/router/src/router/augment.ts` (`notification` route option, `__root` `onForeground`), `apps/router/src/testing/index.tsx` (`simulateNotificationTap`), devtools Linking panel (send a test push through `simctl push` and `adb`), tests and harness tests

**Test scenarios:**
- Covers AE16: a tap opens `/notes/42` with `/notes` beneath it, from the background and from a killed app, on both platforms.
- Covers F7: a cold-start tap while logged out shows login first, and no protected screen renders.
- Covers AE15: the focused match's `foreground` decides between nothing and a banner.
- `onAction` receives a reply action's text input.
- `simulateNotificationTap` on cold start reaches `openUrl` with `source: 'notification'`.
- The devtools "send test push" button delivers a push to the simulator and the emulator.

**Verification:** Tests pass. F7, AE15 and AE16 pass on the iOS simulator and the Android emulator.

### U45. Toasts: API, styling, `__root` defaults and overlay window

**Goal:** Apps show styled, typed toasts configured once in `__root`, rendered above every navigator and modal, on both platforms.

**Requirements:** R142, R143, R144, R145, R146, R147, R148, R149, R150, AE17, AE18; KTD28

**Dependencies:** U31, U42, U43

**Files:**
- `apps/router/src/ui/toast/index.ts` (`toast`, named variants, `toast.custom`, `toast.variant`), `apps/router/src/ui/toast/resolve.ts` (precedence merge), `apps/router/src/ui/toast/queue.ts`
- `apps/router/src/router/augment.ts` (`toast` route option beside `notification`), `apps/router/src/plugin/footer.ts` (variant types)
- native module: the iOS overlay `UIWindow` and the Android activity-attached window, plus the Snackbar path
- tests and `apps/router/test/types/toast.test-d.ts`

**Approach:**
1. First check whether Nitro UI can mount a second React root in a separate native window, and choose the overlay per KTD28.
2. Build the resolver for R147's precedence, then the queue with `maxVisible`, then rendering.
3. The renderer uses the Snackbar path only when KTD28 allows, and the overlay otherwise.
4. Accessibility announcements and reduced motion apply on both paths.

**Test scenarios:**
- Covers AE17: a toast passed to `navigate` shows after the transition, survives a tab switch, and its action fires.
- Covers AE18: the route override, the variant merge and the call options resolve in R147's order, and `toast.variant` is typed from `__root`'s config.
- A toast shows above an open sheet on both platforms (or, on the fallback path, is documented as covered).
- `position: 'bottom'` with only colour changes uses the Snackbar on Android. `position: 'top'` uses the overlay.
- Switching to dark mode re-evaluates `__root`'s `toast` and restyles the next toast.
- A fourth toast with `maxVisible: 3` waits for one to dismiss.
- VoiceOver and TalkBack announce the toast, and reduced motion removes the slide animation.
- `toast.custom` renders a Nitro UI tree whose `dismiss` closes it.

**Verification:** Tests pass. Every scenario passes on the iOS simulator and the Android emulator through the device tools, with screenshots.

### U46. Telemetry core: events, screen views, traces, consent and queue

**Goal:** With `__root` `telemetry` set, the router emits screen views, navigation traces, cold-start timing and errors through adapters, held back until consent and delivered in batches. Without it, no telemetry code ships.

**Requirements:** R151, R152, R153, R154, R155, R156, R157, R158, R161, AE19, AE20, AE21; KTD29

**Dependencies:** U7, U12, U14, U21

**Files:**
- `apps/router/src/telemetry/index.ts` (`telemetry.setConsent`, `track`, `identify`, adapter interface), `apps/router/src/telemetry/events.ts`, `apps/router/src/telemetry/traces.ts`, `apps/router/src/telemetry/queue.ts` (nitro-mmkv)
- `apps/router/src/router/augment.ts` (`telemetry` on `__root` and routes), `apps/router/src/plugin/telemetry.ts` (no-op replacement when `__root` declares none)
- native module (process-start time and first-draw mark), tests and harness tests

**Test scenarios:**
- Covers AE19: one view for `/notes/$id` with navigator, tab and duration, and none for `_tabs`.
- Covers AE20: nothing sent before consent, then a batch after consent once the network returns.
- Covers AE21: a loader error report names the route, carries 20 breadcrumbs and links its trace.
- `track: false` on a route records no view, and `properties` adds params only when returned.
- A bundle built with no `telemetry` in `__root` contains no telemetry module code.
- A cold start records process start, splash, bundle load and first draw in order.
- A redirect loop is reported once with the loop's routes.

**Verification:** Tests pass. A test adapter captures the expected events on the iOS simulator and the Android emulator.

### U47. Sentry and PostHog adapters, native crash reporting and symbol upload

**Goal:** Sentry receives JS errors, traces and native crashes with symbolicated stacks, and PostHog receives screen views and custom events.

**Requirements:** R151 (built-in adapters), R158, R159, R160, F8; KTD29

**Dependencies:** U46, U15, U19

**Files:**
- `apps/router/src/telemetry/sentry/` (`@sentry/core` with a native-bridged transport), `apps/router/src/telemetry/posthog/`
- `apps/router/src/plugin/telemetry.ts` (native options), `apps/router/src/cli/setup.ts` (sentry-cocoa and sentry-android, started at launch), `apps/router/src/cli/sourcemaps.ts` (`nitro-router sourcemaps upload`)
- bundler output of Hermes bytecode source maps (through the plugin, or a `bun patch` of nitro-ui-bundler if it cannot emit them), with tests and fixtures

**Approach:**
1. `setup` adds the native SDKs and starts them in nitro-router's base classes before the bundle loads.
2. The Sentry adapter forwards JS events through the native SDK, so sessions and breadcrumbs are shared.
3. First confirm whether the release bundle can emit source maps for its Hermes bytecode, and where the Static-Hermes symbols for React and the renderer come from. Record the answer.
4. `sourcemaps upload` sends both for a release.

**Test scenarios:**
- Covers F8: a forced native crash at launch, before the bundle loads, appears in Sentry with a symbolicated native stack on the next launch (iOS and Android).
- A JS error in a release build appears with a symbolicated JS stack after `sourcemaps upload`.
- PostHog receives a screen view and a `track` event with the route attached.
- `setup` adds the SDKs idempotently, and the build fails clearly when the DSN env variable is missing.

**Verification:** Tests pass. A test Sentry project and PostHog project receive the events from the iOS simulator and the Android emulator. If no test project is available, verify against a local mock endpoint and say so.

### U48. Telemetry privacy manifest and devtools stream

**Goal:** Store submissions declare what telemetry collects, and developers see events live.

**Requirements:** R162

**Dependencies:** U46, U30

**Files:** `apps/router/src/cli/setup.ts` (`PrivacyInfo.xcprivacy` entries, Android Data safety checklist output), devtools Telemetry panel, tests with native-file fixtures

**Test scenarios:**
- `setup` adds the collected data types for the configured adapters to `PrivacyInfo.xcprivacy`, idempotently, and prints the Android checklist.
- The devtools Telemetry panel shows screen views and spans live as the app navigates.

**Verification:** Tests pass, and the panel is checked in the browser while the app runs on each platform.

### U49. Separate native bar items and bottom toolbar

**Goal:** `headerRightItems` render as separate native bar items, and screens can set a bottom toolbar.

**Requirements:** R110

**Dependencies:** U32

**Files:** `patches/nitro-ui-navigation@0.3.0.patch` (separate `UIBarButtonItem`s and Material top-bar actions with overflow menus, and a bottom toolbar option on both platforms, with nitrogen-regenerated files), `apps/router/src/native/screenOptions.tsx` (`headerRightItems`, toolbar option types), harness tests

**Test scenarios:**
- Three `headerRightItems` render as three separate `UIBarButtonItem`s (separate glass capsules on iOS 26) and as Material top-bar actions, with overflow beyond the bar's room.
- An item with `menu` opens a native menu, and an item with `to` navigates.
- A bottom toolbar with two items shows above the home indicator on iOS and at the bottom on Android, and taps reach their handlers.

**Verification:** Harness tests pass, and screenshots on the iOS simulator and the Android emulator. The change joins the upstream PRs in U18.

### U50. Headless JS runtime: iOS dispatch, Android runtime host patch

**Goal:** JS runs for background work with no scene or activity, on both platforms.

**Requirements:** R163, R164, R165; KTD30

**Dependencies:** U15, U21

**Files:**
- `patches/nitro-ui-runtime@0.3.0.patch`: the Android process-scoped runtime host, and `NitroActivity` attaching to it
- nitro-router's native module: `NitroRouterAppDelegate` task registration and forwarding, and Android host access for workers and services
- the Debug wake-up policy, and harness tests

**Test scenarios:**
- iOS: a background launch with no scene runs JS, and connecting a scene afterwards mounts the navigators.
- Android: a WorkManager job runs JS with no activity, and opening the app afterwards reuses the same runtime, with no second runtime created.
- Debug with no dev runtime: the wake-up is skipped and logs the reason. A release build runs it.

**Verification:** Harness tests pass on the iOS simulator and the Android emulator. The runtime patch joins the upstream PRs (U18).

### U51. Background tasks and transfers

**Goal:** Apps declare background tasks as files, finish work after backgrounding, and run native background transfers.

**Requirements:** R166, R167, R168, R169, F9; KTD30

**Dependencies:** U50, U5

**Files:** `apps/router/src/tasks/defineTask.ts`, `apps/router/src/tasks/finishInBackground.ts`, `apps/router/src/tasks/transfers.ts`, `apps/router/src/plugin/tasks.ts` (discovery of `src/tasks/`), native module, `apps/router/src/cli/setup.ts`, tests

**Test scenarios:**
- A file `src/tasks/sync.ts` is discovered, and `setup` writes its identifier into `BGTaskSchedulerPermittedIdentifiers`, idempotently.
- A forced run of the task (the iOS simulator's debugger trigger, or WorkManager's test driver) calls `run`. The `signal` aborts when the deadline is simulated.
- `finishInBackground` completes a 5-second job after backgrounding on both platforms.
- A background download completes while the app is killed, and `transfers.onComplete` reports it at the next launch.

**Verification:** Tests pass on the iOS simulator and the Android emulator.

### U52. Silent pushes

**Goal:** Silent and data-only pushes run a JS handler headlessly.

**Requirements:** R170, AE23

**Dependencies:** U50, U44

**Files:** `apps/router/src/notifications/silent.ts`, native module (APNs `content-available` handling in `NitroRouterAppDelegate`, FCM data messages in the messaging service), tests

**Test scenarios:**
- Covers AE23: with the app not running, a silent push runs the handler on both platforms (simulator push and emulator FCM test message), with no UI shown.
- A silent push while the app is foregrounded runs the handler once.

**Verification:** Tests pass on the iOS simulator and the Android emulator. The notifications scope no longer excludes silent pushes.

### U53. Network state and offline behaviour

**Goal:** Apps read network state, routes declare offline behaviour, and Query mutations survive being offline.

**Requirements:** R171, R172, R173, AE22

**Dependencies:** U21, U14

**Files:** `apps/router/src/state/network.ts` (`useNetwork`, `onlineManager` wiring), native module (`NWPathMonitor`, `ConnectivityManager`), `apps/router/src/router/augment.ts` (`offline`, `offlineComponent`), `apps/router/src/state/sync.ts` (persisted paused mutations, `useSyncStatus`), tests

**Test scenarios:**
- Covers AE22: going offline shows `/feed`'s `offlineComponent` while `/notes` keeps cached data. Coming back online reloads `/feed`.
- `useNetwork` reports offline and online on toggling the simulator and emulator network, and `isExpensive` on a metered connection.
- A mutation made offline is persisted across an app kill, then replays in order with backoff once online. `useSyncStatus` counts it as pending, then synced.

**Verification:** Tests pass on the iOS simulator and the Android emulator.

### U54. Turso Nitro module

**Goal:** Turso's embedded SQLite with cloud sync runs inside Nitro UI's Hermes runtime.

**Requirements:** R174; KTD31

**Dependencies:** U1

**Files:** a Nitro module (in its own package, so apps without a database never link it) that installs Turso's JSI host objects and links the prebuilt `xcframework` and Android `.so` files, a filesystem implementation, nitro-networking `fetch` for sync I/O, and `apps/router/src/db/turso.ts`, with tests

**Approach:**
1. Install the host objects from `@tursodatabase/sync-react-native` 0.8.4's `cpp/` into the Nitro runtime, replacing `NativeModules.Turso.install()`.
2. Implement the filesystem hook (`setFileSystemImpl`).
3. Confirm Turso's push and pull conflict and merge semantics against Turso Cloud, and record them.

**Test scenarios:**
- The default `turso()` is local-only: it creates a table, inserts and queries on both platforms, and makes no network requests.
- With a Turso Cloud test database, `push()` then `pull()` on a second install converges. The conflict case behaves as documented in this unit.
- A function `authToken` is called for each sync and its token used.

**Verification:** Tests pass on the iOS simulator and the Android emulator. If no Turso Cloud test database is available, local-only checks pass and the sync check is reported as not run.

### U55. Drizzle driver and bundled migrations

**Goal:** Drizzle queries run on Turso, and generated migrations run at startup under the splash.

**Requirements:** R175, R176, AE24; KTD31

**Dependencies:** U54, U19

**Files:** `apps/router/src/db/drizzle.ts` (`drizzle-orm/tursodatabase`, pinned `1.0.0-rc.6`), `apps/router/src/plugin/db.ts` (bundle `drizzle-kit generate` output as a virtual module), the splash latch hook, tests

**Test scenarios:**
- Covers AE24: a new migration runs during the splash, and the first loader sees the new column.
- A Drizzle query and an insert round-trip on both platforms.
- A failing migration fades the splash to `__root`'s error screen and reports the migration name.

**Verification:** Tests pass on the iOS simulator and the Android emulator.

### U56. TanStack DB persistence and collections

**Goal:** TanStack DB's official persistence runs on Turso, and apps get Turso- and MMKV-backed collections.

**Requirements:** R177, R178, R179; KTD31

**Dependencies:** U54, U55

**Files:** `apps/router/src/db/persistence.ts` (`SQLiteDriver` over Turso), `apps/router/src/db/collections.ts` (`tursoCollectionOptions`, `mmkvCollectionOptions`), tests

**Approach:** Mirror `@tanstack/react-native-db-sqlite-persistence`. Confirm that `localStorageCollectionOptions` accepts a custom `storage`, and if it does not, build `mmkvCollectionOptions` on the persistence core instead and record why.

**Test scenarios:**
- TanStack DB's persistence test suite, or its documented contract, passes against the Turso driver.
- A live query over a `tursoCollectionOptions` collection updates after a local write and after a `pull()` that brings a remote change.
- An `mmkvCollectionOptions` settings collection survives an app kill.

**Verification:** Tests pass on the iOS simulator and the Android emulator.

### U57. Optional sync: Turso policy, custom-API outbox, integrations

**Goal:** Apps that want sync either declare a Turso pull and push policy in `__root` or send changes to their own API through an offline outbox. Sync state reaches status hooks, toasts and telemetry. With neither, the database stays fully local.

**Requirements:** R180, R181, R183, R184, F9, AE25; KTD31

**Dependencies:** U56, U51, U52, U53, U45, U46

**Files:** `apps/router/src/db/sync.ts`, `apps/router/src/db/outbox.ts` (MMKV outbox and replayer), `apps/router/src/router/augment.ts` (optional `sync` on `__root`), tests

**Test scenarios:**
- Covers F9: an offline edit is pending, then a background `sync` task pushes and pulls once online, and `lastSyncedAt` updates.
- `pull: { onForeground: true }` pulls on returning to foreground, and `onReconnect` pulls when the network returns.
- `push: { debounce: 500 }` sends one push for three quick edits.
- A failed push raises `toast.error` through `__root`'s toast config and records a telemetry span with the failure.
- Covers AE25: with no `sync` and no `url`, a network monitor records zero requests from the database during create, edit and delete.
- A collection `onInsert` handler made offline queues in the outbox, survives an app kill, and replays in order once online. A failing replay backs off, and `useSyncStatus` reports it as failed.

**Verification:** Tests pass on the iOS simulator and the Android emulator.

### U58. Example: notes-offline

**Goal:** A reference app for the offline-first local data layer, with optional Turso Cloud sync as a second step.

**Requirements:** R182 (`notes-offline`), R183, F9, AE25

**Dependencies:** U57

**Files:** `packages/examples/notes-offline/`

**Test scenarios:**
- Local-only first: in airplane mode with no sync configured, create, edit and delete notes across relaunches (AE25).
- With the optional Turso sync step turned on: edit a note in airplane mode, background the app, restore the network, and see the edit synced without opening the app (background pull).
- A push-triggered sync brings another install's edit.

**Verification:** Both scenarios pass on the iOS simulator and the Android emulator, with a recording.

### U59. Example: settings

**Goal:** A reference app for MMKV collections driving theme, locale and toast preferences.

**Requirements:** R182 (`settings`), R222

**Dependencies:** U56, U40, U42, U45, U70

**Files:** `packages/examples/settings/`

**Test scenarios:**
- Changing theme, locale and toast position persists across a relaunch and applies at once.

**Verification:** Passes on the iOS simulator and the Android emulator.

### U60. Example: chat

**Goal:** A reference app for notifications, outboxes, toasts and auth.

**Requirements:** R182 (`chat`), R188, R189, R203, F10, AE26

**Dependencies:** U44, U45, U56, U64, U66

**Files:** `packages/examples/chat/`

**Test scenarios:**
- A push for the open chat shows nothing, and a push for another chat shows a banner (AE15).
- A message sent offline waits in the MMKV outbox, sends when online, and shows a toast.
- A notification reply action sends the typed reply.
- A biometric lock toggle in the app's settings locks the app on cold start and after time in the background.
- Sign-in uses the OIDC adapter against a local dev provider, or WorkOS when a test environment exists. A deep link to a chat while signed out returns there after login (F10), and signing out resets the stacks (AE26).

**Verification:** Passes on the iOS simulator and the Android emulator.

### U61. Example: todo-rest

**Goal:** A reference app for apps without Turso, using a TanStack query collection over plain REST, plus a section where a local collection syncs to the REST API through the outbox.

**Requirements:** R182 (`todo-rest`), R173, R184

**Dependencies:** U53, U57

**Files:** `packages/examples/todo-rest/` (with a tiny local REST server for development)

**Test scenarios:**
- Adding a todo offline persists the paused mutation, replays it online, and `useSyncStatus` reports it.
- In the outbox section, a todo created offline in a local collection reaches the REST server in order once online.

**Verification:** Passes on the iOS simulator and the Android emulator.

### U62. Native auth pieces: secure store, auth session, PKCE

**Goal:** Any auth provider can store tokens securely, run a native browser sign-in, and create PKCE pairs.

**Requirements:** R185, R196; KTD32

**Dependencies:** U15

**Files:** nitro-router's native module (Keychain and Keystore storage, `ASWebAuthenticationSession`, Custom Tabs), `apps/router/src/auth/native.ts` (`secureStore`, `openAuthSession`, `pkce`), tests

**Test scenarios:**
- `secureStore.set` then `get` returns the value after a relaunch, and `delete` removes it, on both platforms.
- `pkce()` returns a verifier and an S256 challenge that match the RFC 7636 test vector.
- `openAuthSession` against a local test page resolves with the callback URL, and resolves `'cancel'` when the user closes the sheet.
- The callback URL never reaches routing as a screen, including when Android delivers it to the activity.

**Verification:** Tests pass on the iOS simulator and the Android emulator.

### U63. `createAuth`, `requireAuth`, session lifecycle

**Goal:** Apps plug an adapter into the router and get typed auth context, protected layouts, return-after-login, token refresh and stack resets on sign-out.

**Requirements:** R186, R187, R188, R189, R190, R191, F10, AE26, AE28; KTD32

**Dependencies:** U62, U13, U46, U30

**Files:** `apps/router/src/auth/createAuth.ts`, `apps/router/src/auth/requireAuth.ts`, `apps/router/src/router/augment.ts` (`auth` on `__root`), the telemetry identify hook, the devtools session panel, tests and `apps/router/test/types/auth.test-d.ts`

**Test scenarios:**
- Covers F10: a signed-out deep link to a protected route goes to `/login?redirect=…`, then to the target after sign-in.
- Covers AE26: signing out resets every stack, and back from login reaches nothing protected.
- Covers AE28: `context.auth.user` is typed from the adapter, and `getToken()` refreshes an expired token once for concurrent callers.
- A `redirect` param pointing at an unknown path or another app falls back to the home route.
- Sign-in calls telemetry `identify()`, sign-out resets it, and the devtools panel shows the session.

**Verification:** Tests pass on the iOS simulator and the Android emulator, using a test adapter.

### U64. Auth adapters: WorkOS, Better Auth, OIDC

**Goal:** Apps sign in with WorkOS, Better Auth or any OIDC provider through the built-in adapters.

**Requirements:** R192, R193, R194

**Dependencies:** U63

**Files:** `apps/router/src/auth/workos/`, `apps/router/src/auth/better-auth/` (client plugin modelled on `@better-auth/expo`), `apps/router/src/auth/oidc/`, the Auth.js docs page note, tests

**Approach:**
1. First confirm that WorkOS AuthKit accepts PKCE from a public native client with no secret, and record the answer. If it does not, stop and report rather than embedding a secret.
2. The OIDC adapter uses discovery, PKCE, token refresh and end-session.

**Test scenarios:**
- The OIDC adapter signs in against a local dev OIDC provider (for example a Keycloak or Zitadel container), refreshes, and signs out.
- The Better Auth plugin signs in against a local Better Auth server, and its session cookie or token lives only in `secureStore`.
- The WorkOS adapter completes AuthKit sign-in with PKCE against a WorkOS test environment, or the check is reported as not run when none is available.

**Verification:** Tests pass on the iOS simulator and the Android emulator for the adapters with local providers.

### U66. Biometric unlock

**Goal:** Sessions can sit behind biometrics, the app locks after time in the background, and sensitive routes ask on each entry, with no protected content ever shown or leaked to the app switcher.

**Requirements:** R201, R202, R203, R204, R205, R206, R207, AE29, AE30, AE31; KTD32

**Dependencies:** U62, U63, U19, U21

**Files:**
- native module: `SecAccessControl` Keychain items, Keystore keys with `setUserAuthenticationRequired` and `setInvalidatedByBiometricEnrollment`, `LAContext` and BiometricPrompt, the iOS privacy overlay and Android `FLAG_SECURE`
- `apps/router/src/auth/biometrics.ts`, `apps/router/src/auth/lock/` (lock state, built-in lock route, `lockAfter` timer on app state)
- the splash latch hook, the `biometric` route option as middleware, `apps/router/src/cli/setup.ts` (`NSFaceIDUsageDescription`), and testing mocks

**Test scenarios:**
- Covers AE29: a cold-start cancel shows the lock screen, and a match then resolves the router, on both platforms.
- Covers AE30: re-lock after `lockAfter`, an obscured app-switcher snapshot, and enrollment change leading to login.
- Covers AE31: a `biometric: true` route asks on each entry, including through a deep link.
- `biometrics.status()` reports `faceId` on the iOS simulator with Face ID enrolled and `fingerprint` on the emulator. `lockout` is reported after repeated failures.
- `setup` writes a localized `NSFaceIDUsageDescription` when i18n is configured.

**Verification:** Tests pass. Each scenario passes on the iOS simulator (Face ID enrolled, match and non-match through the Simulator menu) and the Android emulator (fingerprint enrolled and touched through the emulator controls), driven with the device tools.

### U65. Deep-linking additions: web links, links export, route `linking`, link testing

**Goal:** Web links open opted-in routes, the hosting files come from the route tree, and links are easy to test.

**Requirements:** R197, R198, R199, R200, AE27

**Dependencies:** U15, U28

**Files:** `apps/router/src/cli/setup.ts` (associated domains, `autoVerify` intent filters), `apps/router/src/cli/links.ts` (`links export`, `links test`), `apps/router/src/router/augment.ts` (route `linking` option), `apps/router/src/linking/` (web-link filtering), `apps/router/src/testing/` (`simulateDeepLink`), tests

**Test scenarios:**
- Covers AE27: the export includes only opted-in routes, a `linking: false` route ignores its custom-scheme link, and an unopted route is not claimed for web links.
- `setup` writes associated domains and `autoVerify` filters idempotently.
- `nitro-router links test /notes/42` opens the route on the simulator and the emulator.
- `simulateDeepLink` reaches `openUrl` with `source: 'deepLink'`.

**Verification:** Tests pass on the iOS simulator and the Android emulator. Universal-link and App Link verification against a real domain is reported as not run when no hosted domain is available.

### U67. Styling core: CSS to Nitro UI props, conditions, transitions

**Goal:** CSS compiles to Nitro UI `layout`, `style` and `Text` props at build time, with conditions handled by a small runtime that re-renders only what needs it.

**Requirements:** R208, R209, R210, R211, R212, R213, R214, AE32, AE35; KTD33

**Dependencies:** U5

**Files:** `packages/style/package.json` (its own published package), `packages/style/src/core/` (lightningcss parsing, declaration mapping, static and dynamic split, atomic table, warnings), `packages/style/src/runtime/` (merger, condition sources, group context, transitions), tests and fixtures

**Test scenarios:**
- Covers AE32: static classes become a hoisted constant, and a dark-mode change and a press update only the subscribed view.
- Covers AE35: `grid` warns with the file name.
- `linear-gradient` becomes the native gradient, `box-shadow` becomes a `boxShadow` array, and a hex colour becomes `0xRRGGBBAA`.
- Breakpoint and orientation conditions update on window resize, including an iPad split view.
- `motion-reduce` disables a transition when reduced motion is on.

**Verification:** Tests pass, and the AE32 screen behaves as described on the iOS simulator and the Android emulator.

### U68. Tailwind front end

**Goal:** Apps style any Nitro UI component with Tailwind v4 classes through Tailwind's own engine.

**Requirements:** R215, R216, AE33; KTD33

**Dependencies:** U67

**Files:** `packages/style/src/tailwind/` (Rolldown plugin with `@tailwindcss/node` and `@tailwindcss/oxide`, `ios:`, `android:` and `landscape:` variants, safe-area utilities, `cn()`), `apps/router/src/plugin/tailwind.ts` (re-export), tests and fixtures

**Test scenarios:**
- Covers AE33: `ios:` classes are absent from an Android bundle.
- `@theme`, `@utility` and `@variant` in `src/global.css` work as on the web.
- cva and tailwind-variants produce the expected classes.
- `pt-safe` pads by the top safe area on a device with a notch.
- Editing a class while the dev server runs updates the screen.

**Verification:** Tests pass, with screenshots on the iOS simulator and the Android emulator.

### U69. StyleX front end

**Goal:** Apps style Nitro UI components with StyleX through its official compiler, with the same conditions as Tailwind.

**Requirements:** R217, R218, R219, AE34; KTD33

**Dependencies:** U67

**Files:** `packages/style/src/stylex/` (Rolldown integration of the StyleX compiler, the `stylex.props()` runtime, `defineVars` and `createTheme` mapping), `apps/router/src/plugin/stylex.ts` (re-export), tests and fixtures

**Approach:** First confirm how StyleX's compiler output can be consumed outside a CSS file (rule objects or emitted CSS), and record it. List which StyleX features have no native equivalent, and make each a build warning.

**Test scenarios:**
- Covers AE34: a dark-mode media query and an `:active` transform behave like Tailwind, and `::before` warns.
- `stylex.defineVars` tokens resolve to `defineTheme` values.
- `@media (min-width)` follows window breakpoints.

**Verification:** Tests pass, with screenshots on the iOS simulator and the Android emulator.

### U70. Router styling integration: theme tokens, UI defaults, devtools panel

**Goal:** The router's theme, native UI components and devtools work with both styling front ends.

**Requirements:** R214 (theme tokens), R220, R221, R222

**Dependencies:** U67, U68, U69, U42, U32, U30

**Files:** `apps/router/src/style/` (expose `defineTheme` as Tailwind `@theme` tokens and StyleX vars), `apps/router/src/ui/` (`className` and StyleX props, default styles), the devtools styles panel, `packages/examples/settings/` (Tailwind, plus a StyleX screen), tests

**Test scenarios:**
- A `defineTheme` colour is usable as a Tailwind class and as a StyleX var, and a per-platform system colour stays dynamic.
- A `Button` from `nitro-router/ui` accepts `className` overrides over its default styles.
- The devtools panel shows the resolved `layout` and `style` for a selected view.
- The `settings` example renders the same on its Tailwind and StyleX screens.

**Verification:** Tests pass. The `settings` example runs on the iOS simulator and the Android emulator, with screenshots.

### U71. Permissions

**Goal:** Apps declare permissions once, routes require them with an explain-first screen, and usage strings are written and localized for them.

**Requirements:** R223, R224, R225, R226, AE36

**Dependencies:** U13, U15, U40

**Files:** `apps/router/src/permissions/`, `apps/router/src/plugin/permissions.ts`, native module (camera, photos, location, microphone, contacts and notifications status and requests), `apps/router/src/cli/setup.ts` (usage strings), tests

**Test scenarios:**
- Covers AE36 on both platforms.
- A blocked permission shows `openSettings` instead of a prompt.
- `setup` writes localized usage strings idempotently.
- Limited photo access reports `'limited'` on iOS.

**Verification:** Tests pass on the iOS simulator and the Android emulator, driving the system prompts through the device tools.

### U72. In-app purchases

**Goal:** Apps sell subscriptions and one-time products through StoreKit 2 and Play Billing, and gate routes by entitlement.

**Requirements:** R227, R228, R229, R230, R231, R232, AE37

**Dependencies:** U13, U46

**Files:** `apps/router/src/purchases/` (`useProducts`, `buy`, `restore`, `useEntitlements`, `manageSubscriptions`, `requireEntitlement`, adapter interface), native module (StoreKit 2 with transaction listeners, Play Billing), tests

**Test scenarios:**
- Covers AE37 on iOS with a StoreKit configuration file and on Android with Play Billing test products, or report the Android check as not run without a Play test track.
- A refund or revocation removes the entitlement on the next foreground.
- `restore()` brings back a non-consumable after reinstall.
- A purchase records a telemetry event.

**Verification:** Tests pass. AE37 passes on the iOS simulator using a StoreKit configuration file.

### U73. Feature flags and experiments

**Goal:** Routes and components read typed flags and experiments from an adapter, cached for cold start, with exposure reported.

**Requirements:** R233, R234, R235, R236, AE38

**Dependencies:** U13, U46, U19

**Files:** `apps/router/src/flags/` (PostHog, GrowthBook and custom adapters, MMKV cache, `useFlag`, `useExperiment`), `apps/router/src/plugin/flags.ts` (typing from `flags.ts`), route `flag` and `variant` options, tests

**Test scenarios:**
- Covers AE38.
- An experiment renders the assigned variant's component and sends one exposure event.
- An unknown flag name fails type-checking.

**Verification:** Tests pass on the iOS simulator and the Android emulator with the custom adapter.

### U74. Secure screens and capture detection

**Goal:** Sensitive routes cannot be captured or seen in the app switcher, and apps learn when other screens are captured.

**Requirements:** R237, R238

**Dependencies:** U7, U66

**Files:** native module (`FLAG_SECURE` per focused screen, the iOS secure text-layer container, switcher blur reusing the biometric lock overlay), `apps/router/src/router/augment.ts` (`secure`), `useScreenCapture`, tests

**Test scenarios:**
- A screenshot of a `secure` screen is blank on Android and blanked on iOS, and the app switcher shows it blurred.
- Leaving the secure screen restores normal capture.
- `useScreenCapture` fires on an iOS simulator screenshot of a normal screen.

**Verification:** Checked on the iOS simulator and the Android emulator through the device tools.

### U75. Sheet detents

**Goal:** Sheet routes use native detents, and a deep link can open a sheet at a detent.

**Requirements:** R239, R240, AE39 (sheet half)

**Dependencies:** U7, U11, U14

**Files:** `patches/nitro-ui-navigation@0.3.0.patch` (detents, grabber, corner radius, background interaction, Material bottom sheet heights), `apps/router/src/native/sheet.ts` (`useSheet`, search-param binding), tests and harness tests

**Test scenarios:**
- A `['medium', 'large']` sheet opens at medium, drags to large, and `useSheet().detent` follows.
- `myapp://notes/filters?detent=large` opens at large.
- A non-dismissible sheet ignores swipe-down, and a dismissible one runs `onBeforeRemove`.

**Verification:** Harness tests pass, with screenshots on the iOS simulator and the Android emulator. The patch joins the upstream PRs.

### U76. Search indexing

**Goal:** Visited pages and app-chosen entries appear in system search, and results open through the deep-link pipeline.

**Requirements:** R241, R242, R243

**Dependencies:** U15, U24

**Files:** `apps/router/src/spotlight/`, native module (CoreSpotlight, AppSearch), route `index` option, tests

**Test scenarios:**
- Visiting `/notes/42` indexes it, and searching its title in iOS Spotlight finds it, opening `/notes/42` through `openUrl`.
- `index: false` keeps a route out, and `spotlight.remove` deletes an entry.
- An entry past `expires` is gone.

**Verification:** Checked on the iOS simulator and the Android emulator (AppSearch query through a test harness where system search is not driveable).

### U77. Header search bar

**Goal:** Screens get a native search bar bound to a typed search param.

**Requirements:** R244, R245, AE39 (search half)

**Dependencies:** U10, U49

**Files:** `patches/nitro-ui-navigation@0.3.0.patch` (`UISearchController` with scope bar, Material 3 search bar with chips), `apps/router/src/native/headerSearch.ts`, tests

**Test scenarios:**
- Typing updates `?q=` after the debounce, and `myapp://notes?q=milk` fills the bar.
- Scopes map to a typed param and to chips on Android.
- `hideWhenScrolling` hides the bar on scroll on iOS.

**Verification:** Harness tests pass, with screenshots on both platforms. The patch joins the upstream PRs.

### U78. Sharing

**Goal:** Apps share route links, URLs and files through the system share sheet.

**Requirements:** R246

**Dependencies:** U65

**Files:** `apps/router/src/share/`, native module (`UIActivityViewController`, Android share intent), tests

**Test scenarios:**
- `share({ to: '/notes/$id', params })` shares the route's universal link.
- Sharing a file returns `{ completed, activity }`, and `excludedActivities` hides Print on iOS.

**Verification:** Checked on the iOS simulator and the Android emulator.

### U79. Route forms and keyboard

**Goal:** Forms built on TanStack Form protect unsaved changes, and routes control keyboard behaviour.

**Requirements:** R247, R248, R249, AE40

**Dependencies:** U12, U11, U40

**Files:** `apps/router/src/form/useRouteForm.ts` (TanStack Form, `preventLeave` through `usePreventRemove`), `apps/router/src/native/keyboard.ts` (route `keyboard` option over `useKeyboardInset()` and `Keyboard.dismiss()`), field focus chaining, tests

**Test scenarios:**
- Covers AE40 for back swipe, back button and sheet swipe-down on both platforms.
- `avoid: 'inset'` keeps the focused field above the keyboard.
- `dismissOnNavigate` closes the keyboard on push.
- `returnKeyType="next"` moves focus to the next field.

**Verification:** Tests pass on the iOS simulator and the Android emulator.

### U80. Accessibility

**Goal:** Navigation is accessible by default, and the devtools catch common mistakes.

**Requirements:** R250, R251, R252, AE41

**Dependencies:** U7, U30

**Files:** `apps/router/src/a11y/` (focus and announcement on navigation, `useAccessibility`, `maxFontScale`), native module (screen reader, bold text and font scale state), reduced-motion transition switch, devtools accessibility panel, tests

**Test scenarios:**
- Covers AE41 with VoiceOver on the iOS simulator (Accessibility Inspector) and TalkBack on the emulator.
- `maxFontScale: 1.6` caps text at the largest accessibility size.
- The panel flags an unlabeled button and a 30-point tap target.

**Verification:** Checked on the iOS simulator and the Android emulator.

### U81. Device helpers

**Goal:** Apps get haptics, clipboard, review requests and the system photo picker, bundling only what they import.

**Requirements:** R253, R254, R255, R256

**Dependencies:** U1

**Files:** `packages/device/` (one small Nitro module per helper, each autolinked only when installed and imported), `apps/router/src/device/` (re-exports for `nitro-router/device`), tests

**Test scenarios:**
- Each helper works on both platforms. `imagePicker.pick({ limit: 5 })` returns up to five images with no permission prompt.
- An app importing only `haptics` links no other helper's native code.

**Verification:** Checked on the iOS simulator and the Android emulator.

### U84. Tab bar accessory slot

**Goal:** A mini player or similar persistent UI sits above the native tab bar, the way iOS and Android apps place it, instead of in a box under the tabs.

**Requirements:** R65 (as amended), R60–R64

**Dependencies:** U7, U8, U49

**Files:** `patches/nitro-ui-navigation@0.3.0.patch` (tabs accessory on both platforms), the tabs screen options and `augment.ts` (a typed `accessory` option naming one of the layout's slots), the slot outlet wiring, `packages/examples/kitchen-sink` and `packages/examples/sync-lab` (use it, add tab icons, safe-area padding), tests

**Approach:**
1. A `tabs` layout takes `accessory: '<slot name>'`, type-checked against the layout's own slots. The slot keeps its own routes, stack, pending and error states (R61–R63).
2. iOS 26 and later: render the slot into `UITabBarController.bottomAccessory` (with the inline and expanded placements the system provides). Earlier iOS: a bar pinned above the tab bar, with the tab content's bottom inset adjusted.
3. Android: a bar laid out directly above the Material bottom navigation, with the tab content's bottom inset adjusted, and hidden with the bottom navigation when a screen hides it.
4. The examples drop their fixed-height slot boxes, use the accessory, and get tab icons and safe-area padding.

**Test scenarios:**
- On both platforms the tab bar sits at the bottom of the screen and the accessory sits directly above it. Tab content is not covered by either.
- `navigate({ to: '/queue', slot: 'player' })` changes only the accessory. Switching tabs keeps the accessory's screen.
- A screen that hides the tab bar hides the accessory with it. A modal or sheet covers both.
- `accessory` names an unknown slot: a type error, and a generation error.

**Verification:** Unit and type tests, harness on both platforms, and screenshots on the iOS simulator and the Android emulator.

### U85. Native UI conformance: bars, navigation and modals

**Goal:** Headers, transitions, modals and sheets look and behave like native iOS 26/27 and Android 16 apps.

**Requirements:** R10–R16, R106, R110 (session-settled: user-directed, 2026-12-05 — scope from the UI critic's audit; chosen over fixing only blockers and over including after-alpha features)

**Dependencies:** U7, U10, U49, U84

**Scope (from the 2026-12-05 UI audit):**
- iOS: themed apps keep translucent bars, transparent at the scroll edge and glass on iOS 26 (the theme stops setting header and tab bar backgrounds). Sheet detents 0.5 and 1 map to `.medium()` and `.large()`. Modals use the same navigation controller as pushes, so tint and large titles apply. `headerLeft` sits beside Back.
- Android: modals host the same screen view as pushes, so header items, search, colours and tint work in sheets. Push and pop slide (Material shared axis X), with predictive back. A plain `modal` opens full screen. `MaterialToolbar` at 64 dp that lifts on scroll. Header search is the M3 pill with a vector icon.
- New options: `presentation: 'fullScreen'`; `headerLeftItems`; `HeaderBarItem.style: 'plain' | 'prominent'` and `group`; `headerBackTitle`; `headerBackVisible`.

**Added from the wave E device pass (2026-12-05):** the router owns the iOS top inset, because three of four examples doubled it; a `tabBarHidden` screen gets the system bar inset at the bottom; the Debug error indicator must not cover the tab bar or bottom controls.

**Also (second critic, 2026-12-05):** decide whether a failed keychain session read at launch is a warning or a silent signed-out state; today it raises the Debug pill before the user does anything.

**Test scenarios:** bars at the top and mid-scroll in light and dark; a recording of push, pop and predictive back; a `fullScreen` form with Close and Save; a themed `modal`; medium and large sheets; header search with scopes; harness checks for bar items inside an Android modal and sheet detent indices.

**Verification:** Unit and harness tests, and light and dark screenshots of each scenario on the iOS simulator and the Android emulator, reviewed by a paired UI critic.

### U86. Native UI conformance: controls, forms and theming

**Goal:** `nitro-router/ui` controls and forms look, scale and respond like native controls on both platforms, in the app's colours.

**Requirements:** R100–R110, R127–R131 (session-settled: user-directed, 2026-12-05 — scope from the UI critic's audit)

**Dependencies:** U33, U42, U49, U70

**Scope (from the 2026-12-05 UI audit):**
- Android: controls, dialogs and the bottom bar use the app's palette, and dynamic colour when `android.dynamicColor` is set, instead of stock Material 3. Buttons get stateful colours, so disabled, pressed and per-style ripples are right. Material date and time pickers. ActionSheet is a bottom sheet. Destructive items use `colorError`. A 48 dp minimum tap target. BottomSheet has a drag handle.
- iOS: destructive prominent buttons are a red fill; one cross-platform default button style. List, section and field text follows Dynamic Type. Text fields lose the rounded-rect border. The segmented control is untinted. BottomSheet content is pinned to the safe area.
- New props: `TextField` `autoComplete`, `autoCapitalize`, `autoCorrect`, `clearButton`, `multiline`, `label`, `error` and `helper`; an iOS `tinted` button variant.
- The examples use system grouped backgrounds and theme roles instead of hard-coded colours.

**Added from the wave E device pass (2026-12-05):** bare `Text` defaults to the theme's text colour, because every example needed a themed wrapper for dark mode; Android status and navigation bar icon styles follow the resolved scheme without an app-level night theme; iOS `ListItem` navigation rows show a disclosure chevron; `Form` puts a gap between a section footer and the next header on Android.

**Also (second critic, 2026-12-05):** a `Button` on a tinted background picks a contrasting title colour on iOS; the Android segmented control fills its row; iOS light grouped lists use white cards on the grouped background; full-width filled buttons centre their title on iOS; the chat conversation gets message styling and moves Share to the top bar; the Android dark destructive button (salmon fill with indigo text) is fixed with M4.

**Test scenarios:** every button variant enabled, pressed, disabled and destructive; controls and the tab bar with dynamic colour under two wallpapers; a sign-in form at default and largest text size, with autofill and an error; the chat composer growing to four lines; date, time, action sheet and segmented control.

**Verification:** Unit and harness tests, and light and dark screenshots on both platforms, reviewed by a paired UI critic.

### U87. Native tab variants

**Goal:** Tabs offer the variants iPhone and Android apps use, not just one bar style.

**Requirements:** R9, R65 (session-settled: user-directed, 2026-12-05)

**Dependencies:** U7, U84

**Scope:**
- iOS: an internal move to `UITab`; `tabBarMinimizeBehavior: 'automatic' | 'never' | 'onScrollDown' | 'onScrollUp'`; a search tab (`tabRole: 'search'`); `tabHidden`; `useTabAccessoryPlacement(): 'inline' | 'expanded'`.
- Android: `tabBarLabelVisibility: 'auto' | 'labeled' | 'selected' | 'unlabeled'`; a dot badge (`tabBarBadge: true`); animated hiding; a clear error past five tabs; the active indicator colour follows the theme.
- Both: tapping the selected tab pops its stack to the root, then scrolls to the top.
- Deferred: the iPad sidebar-adaptable style, tab groups, and the Android navigation rail and adaptive navigation.

**Added from the wave E device pass (2026-12-05):** the iOS accessory keeps the app tint in dark mode; in Android landscape the player plus bottom bar take about 40% of the height, which the deferred navigation rail would solve.

**Test scenarios:** minimise on scroll; the search tab; a hidden tab; each label mode; a dot badge; tap-to-root and scroll-to-top on both platforms; the accessory in both placements.

**Verification:** Unit and harness tests, and screenshots and recordings on both platforms, reviewed by a paired UI critic.

### U88. Android build-time Material colour resources

**Goal:** Every Material widget on Android, including date and time pickers and dialogs themed only by the Activity's XML theme, uses the app's colour, not stock purple.

**Requirements:** R127–R131 (session-settled: user-directed, 2026-12-05 — chosen over shipping purple pickers in seeded-colour apps)

**Dependencies:** U86

**Approach:**
1. At build time, generate Material 3 colour resources (`values/` and `values-night/`) from the theme's primary, with the same Material colour utilities U86 uses at runtime, so build-time and runtime colours match.
2. `setup` points the app's Activity theme at a Material 3 theme that uses those resources, idempotently, and leaves dynamic colour on top when `android.dynamicColor` is set.
3. Regenerate when `src/theme.ts` (or `themeEntry`) changes; `doctor` reports stale resources.

**Test scenarios:** a green-seeded app shows green date and time pickers, alert dialogs and the bottom sheet in light and dark; dynamic colour still wins when enabled; rerunning setup writes nothing; changing the primary regenerates the resources.

**Verification:** Unit tests for generation and setup idempotency, and light and dark screenshots on the Android emulator, reviewed by a paired UI critic.

### U89. Framework UI follow-ups from the example critics

**Goal:** The controls and bars the example apps needed workarounds for behave natively, so examples and apps don't work around the framework.

**Requirements:** R100–R110, R127–R131 (session-settled: orchestrator default, user offered deferral on 2026-12-06 and did not object)

**Dependencies:** U85, U86, U87, U88

**Scope, from the U58, U61 and U87 critics and the wave E/F device passes:**
- **Controls (`nitro-router/ui`):**
  - Android `ContextMenu` around a pressable `ListItem` opens on long-press. Android rows get swipe actions, so delete works from a list on Android.
  - `ListItem`: line limits, a bold title, a leading slot with icon colour, dimmed and struck-through titles, and hosting a field.
  - `TextField`:
    - `autoFocus`, a typed `ref`, and font size and weight;
    - the caret stays above the keyboard in a scroll view;
    - the borderless Android field drops its 56 dp height and padding;
    - outlined fields don't clip at large font.
  - `SwipeActions`: full swipe and the iOS 26 look.
  - The toast default matches each platform: an iOS banner-style toast, and a Material snackbar with good dark contrast.
  - `ProgressView` gets a colour prop.
  - The theme gets a secondary-text role.
  - Pull-to-refresh.
  - Views take an accessibility label and state.
  - The shared Android `Switch` shows its title and respects the card inset.
- **Bars (after U87 merges):**
  - the Android bar tint uses the seeded primary;
  - the Android title and search icon follow font scale;
  - the overflow popup is anchored and on-scheme, with destructive icons;
  - the iOS `headerRightItems` glyphs take the tint;
  - the toast clears the iOS 26 bottom search bar by itself;
  - the full-screen route's status bar style follows its background.
- **Data:** `useSyncStatus` counts mutations the server refuses while online.
- **Examples:** remove the workarounds the examples added for these, such as the hard-coded toast offset, the manual previews and the titled switch rows.

**Test scenarios:** each item on both platforms in light and dark, through the examples that hit it (notes-offline, todo-rest, chat, kitchen-sink), plus unit and harness tests where the behaviour is observable.

**Verification:** Unit and harness tests, and light and dark screenshots on the iOS simulator and the Android emulator, reviewed by a paired UI critic.

### U82. Part-6 review residuals

**Goal:** The findings part 6's review left open are fixed.

**Requirements:** R106 (Alert, ActionSheet, BottomSheet), R110 (bar items), R127–R131 (theming)

**Dependencies:** U33, U42, U49

**Files:** `apps/router/src/ui/dialogs.ts`, `apps/router/ios/ui/HybridSharedControls.swift`, `apps/router/src/theme/` (missing native module), the Android BottomSheet view, the bar-item press registry, tests

**Approach:**
1. An Alert or ActionSheet action whose `onPress` throws still settles the promise (resolve in a `finally`), and the Android click listener catches the throw.
2. An iPad action sheet with no cancel action, dismissed by tapping outside, resolves as cancelled.
3. A missing RouterTheme native module falls back to the JS theme with a development warning instead of throwing.
4. The Android `dynamicColor` palette refreshes on configuration change.
5. An Android BottomSheet unmounted while open is dismissed.
6. Pressed bar-item handlers are removed when their screen unmounts.

**Test scenarios:**
- A throwing `onPress` resolves the dialog promise on both platforms.
- An iPad action sheet tapped outside resolves `'cancel'` (iPad simulator).
- Unmounting a screen with an open BottomSheet leaves no sheet on screen.
- The bar-item registry is empty after its screen unmounts.

**Verification:** Tests pass on the iOS simulator, an iPad simulator and the Android emulator.

### U83. Configurable paths and tsconfig aliases

**Goal:** Apps choose their own folder layout (for example `src/app` with colocated `modules/` and `__tests__/`), and aliased imports resolve platform variants like relative ones.

**Requirements:** R1, R46, R59, R74, R119, R127, R166, R215, R233 (as amended), R257, R258, R259; KTD34

**Dependencies:** U5, U9, U20, U26, U39, U51, U68, U73

**Files:** `apps/router/src/plugin/options.ts` and a new paths resolver, `plugin/generate.ts`, `plugin/theme.ts`, `plugin/flags.ts`, `plugin/tasks.ts`, `plugin/platform.ts`, the env, tailwind and i18n plugins, `apps/router/src/cli/setup.ts` and `doctor`, `apps/router/src/testing/`, the setup template, the examples, tests

**Approach:**
1. Add the options and one resolver that every plugin reads paths through. Defaults keep today's behaviour exactly.
2. `themeEntry`, `flagsEntry` and `tasksDirectory`: auto-detect when unset, fail naming the path when set but missing, and turn off when `false`.
3. Compile `routeFileIgnorePattern` once and share it between `scanRoutes`, `scanSlots`, the generator config and the platform plugin.
4. Move `routerEntry` resolution to `srcDirectory`. Update the examples and the template for this breaking change.
5. Platform plugin: retry sources matching a tsconfig `paths` pattern with the platform suffix first, then the bare path. Apply the not-found stub handling to aliased imports into the routes directory.
6. Tests and `nitro-router/testing` set `resolve.tsconfigPaths: true`.
7. CLI: `setup --routes <dir>`, the template's `"@/*"` path, and `doctor` warnings for near-miss names and route-shaped files the ignore pattern hides.

**Test scenarios:**
- Paths: a routes directory renamed to `app`; `modules/` and `__tests__/` ignored, including `.ios` files inside them; a custom `srcDirectory`; custom theme, flags and tasks entries; a configured entry that is missing fails the build naming it; `false` turns detection off; `routerEntry` resolves from `srcDirectory`; defaults unchanged.
- Aliases: an alias with shared and `.ios` files picks the iOS file on iOS and the shared file on Android; an alias to an iOS-only file resolves on iOS and gives the not-found stub on Android when it is a route; an `extends` chain; a workspace package through an alias; a non-alias package import is untouched.
- Harness, on both platforms: a sync-lab variant using an `app` routes directory with a colocated `modules/` folder and an aliased `.ios` import builds and renders.

**Verification:** Unit tests, plus the harness and a native build on the iOS simulator and the Android emulator.

### U16. Example app: kitchen-sink

**Goal:** A realistic example app demonstrates every R43 feature on both platforms, with router and native in agreement after every step of F1–F5.

**Requirements:** R43, success criteria; KTD10 (opt-in on), KTD11

**Dependencies:** U8, U9, U10, U12, U13, U14, U15, U19, U21–U27, U30, U32–U34

**Files:**
- `packages/examples/kitchen-sink/` (Nitro UI app: `app.json` with plugin options including `linking` and `splash`, native files written by `nitro-router setup`, `src/router.tsx`, `src/routes/__root.tsx` with a Query provider, `src/routes/**` with tabs, nested stacks, a modal, a `@player` slot, an `.ios`-only route, `_authed` middleware, deep-link config, loader-backed screens using TanStack Query)
- `packages/examples/kitchen-sink/__tests__/flows.harness.tsx`

**Approach:** Build on sync-lab's lessons, not its code. sync-lab stays as the sync regression lab. Run the flow matrix on the iOS simulator and the Android emulator.

**Test scenarios:**
- F1–F5 each end with router location, outlet snapshot and native screens in agreement, on iOS.
- F1–F5 each end the same way on Android.
- Android system back at a nested stack pops one screen and syncs.
- The `.ios`-only route shows the not-found screen on Android (AE9).

**Verification:** The harness passes on both platforms. A screen recording of F1–F5 on each platform is captured for review.

### U17. Update the existing docs site

**Goal:** Developers can install and use nitro-router from the docs alone, and the docs match the shipped code.

**Requirements:** R42, R257–R259; KTD16, KTD34

**Dependencies:** U16, U59, U60, U83 (U17 runs after U83 merges, or as wave F's last unit, never in parallel with U83)

**Files:** `apps/docs/` (Astro 7.4 + Fumadocs 16.19 / @fumadocs/astro 0.3, `src/content/docs/**`)

**Starting point:** the site already exists on branch `feat/build-router-docs` (`1ad0b99`..`f7d75b5`, 76 MDX pages: getting-started, routing, 27 feature pages, guides, reference, alpha-status, upstream-patches). It builds 78 pages. It is merged into wave F's integration branch, or into alpha after wave E, whichever comes first, and is not rebuilt. (session-settled: user-directed, 2026-12-05 — chosen over rebuilding the site)

**Approach:**
1. Replace each stale "Planned" note (26 pages) for a feature that has shipped with the real API, taken from the code on the merged tree. That covers auth, biometrics, telemetry, database and optional sync, secure screens, permissions, purchases, flags, forms, share, device helpers, accessibility, search indexing, header search and presentation/detents. Features that are still planned keep the note, with the API from the plan. Never invent an API.
2. After U83: rewrite `getting-started/project-structure.mdx` and `guides/configuration.mdx` for `srcDirectory`, the `*Entry`/`*Directory` options and `routeFileIgnorePattern`, showing the default layout next to a `src/app` + `modules/` layout. Add a "Path aliases" section on tsconfig `paths` to the platform-files page (R259), and correct every `routerEntry` mention to its `srcDirectory` base.
3. Add one page each for the settings, chat and kitchen-sink examples, including the note that a fresh checkout's gitignored route tree appears only after the first bundle or native build.
4. Put the recorded gaps on `alpha-status.mdx`: `nitro-router/testing` cannot simulate a foreground notification, the current locale cannot be read outside React, and any header options confirmed missing.

**Test expectation:** none, because this unit is content only.

**Verification:** The docs `build` and typecheck pass. A browser check of the main pages covers navigation, search, dark and light mode, code blocks and phone width. Wave F's review checks the docs against the code.

### U18. Upstream PRs to margelo/nitro-ui

**Goal:** The #932 and #933 fixes are proposed upstream so nitro-router can make R21, R35 and R39 the default once they are released.

**Requirements:** Key Decision on patch-and-upstream; KTD10, KTD11

**Dependencies:** U2, U11

**Files:** none in this repo. The diffs come from `patches/`, and the harness tests move to nitro-ui's `apps/example/__tests__/`.

**Approach:**
1. Send #932 first, as its own PR with the stack-sync harness test. The PR description names the overlap with open PR #970, which fixes the reset half of #932 and #955.
2. Send #933 as a second PR after #932, with the prevent-remove harness test and regenerated nitrogen files.
3. Send the status bar and orientation screen-controller changes from U22 as a third PR, after #933.
4. List the non-code proposals for maintainers: incoming-URL events in `Linking`, built-in `.env` loading, and a runtime bundle-source hook.
5. Ask the user before opening each PR, since it publishes outside this repo.

**Test expectation:** none in this repo. Each upstream PR carries its own harness test.

**Verification:** Each PR is opened with the user's approval and linked, and the patch in `patches/` matches the PR diff.

---

## Verification Contract

| Gate | Command or method | Applies to |
|---|---|---|
| Install | `bun install` applies `patchedDependencies` without errors | all units |
| Build | `bun run build` | all units |
| Types | `bun run typecheck`, including `apps/router/test/types/*.test-d.ts` | U4–U15, U19, U20 |
| Unit tests | `bun run test` (`vp test` per package) | U1, U3–U15, U19, U20 |
| Lint and format | `bun run lint`, `bun run format:check` | all units |
| Native harness | `bun run nitro-ui test --platform ios <name>` inside the example app | U2, U3, U7, U11, U16 |
| Simulator flows | Drive the example app on the iOS simulator with the device automation tools; screenshot each step | U3, U6–U8, U10, U12–U16, U19, U20 |
| Android | The same flows on the Android emulator | U11 (Android cases), U16 |
| Security review | Review of changed code by the reviewer role, covering the Nitro URL module, URL prefix filtering, rewrite input handling, the CLI's native-file edits and the env plugin's prefix filter | U15, U16, U19, U20 |

The U3 gate must pass before U4 starts. Each unit is tested before the next starts, and the code review and implementation review run per unit.

---

## Definition of Done

- Every unit's Verification holds, and every gate in the Verification Contract that applies to it passes.
- U3's simulator matrix passes before any later unit started.
- F1–F5 run on the iOS simulator and the Android emulator with router location, outlet snapshot and native screens in agreement after every step.
- No runtime import of `react-dom` or `@tanstack/react-router` exists in `apps/router/dist`. The only runtime import from `@react-navigation/core` is `NavigationIndependentTree`, and only one copy of that package resolves in the example apps.
- The KTD10 opt-in defaults off, and the docs state its upstream requirement.
- The patches in `patches/` match the upstream PR diffs, and no copy of the native stack exists in nitro-router.
- Docs and README describe the release as alpha.
- No abandoned-attempt code, debug logging or unused prototype paths remain in the diff. sync-lab remains as the sync regression lab.
- Nothing is committed until the user asks.

---

## Deferred / Open Questions

These are review items left for the author. They do not block implementation of the units they do not touch.

### From 2026-12-06 Android dark-mode rounds (after wave F)

Merged into `feat/nitro-router-alpha` at `4cd0697` (three rounds on `fix/android-dark`, `-2` and `-3`, plus `33a0857`). Gate green. Three gpt-6-astra reviews; the last found no blocker or major. The Fable 5.2 critic passed it on UI grounds. Evidence is in `/tmp/nr-evidence/android-dark{,-2,-3}/`, from a sync-lab release build.

- **Closed:** the cold-start flash in dark (the router painted the root white; Android's root is now clear and the launch layer is held until the first load settles), empty frames on push and back, a push freeze when the app forces the opposite scheme (round 1's splash hold surviving an Activity recreate), stale control colours after a live switch, a leak of every control through the scheme callbacks, setup rewriting a custom theme parent, the in-app scheme switch repainting in two steps (the recreated window now waits for JavaScript, with a soft 500 ms cap), and sync-lab's release build failing in R8 (a consumer `-dontwarn` for one Play Services class).

- **Fix before the alpha is released**
  - The splash icon blinks off for 150–550 ms during launch when the app's scheme matches the system's. Not compared with the alpha before these rounds.
  - Predictive back doesn't visibly track the finger under injected input, and a cancel is unverified. Needs a hand test.
  - The delay from tapping the in-app scheme switch to the new frame is unmeasured; recordings show 0.6–1 s but inflate it.

- **Minor follow-ups**
  - On a forced-opposite launch the splash switches palette for about 100–130 ms; Android 13+ per-app night mode could fix it. That launch also holds the window 58–294 ms, with no before-numbers.
  - The status bar icons lag a scheme change: about 375 ms to light, 270–330 ms to dark.
  - A scrollbar thumb flashes after a recreate; labels fade to grey for about 70 ms during a system toggle to light; the back arrow lingers about 100 ms after a committed back.
  - The selected segmented-control label is dim in dark; carousel titles run under their icons.
  - The popped-screen hardware-capture fallback (API 29+) was never triggered on a device; API 26–28 drop the picture when software drawing rejects hardware content. The software capture is full-size per pop. The shared renderer isn't released under foreground memory pressure (`TRIM_MEMORY_RUNNING_CRITICAL`).
  - The draw hold's 500 ms cap is soft and was never provoked.
  - The theme parser doesn't decode entities and accepts a duplicate `name`.
  - sync-lab's intro video was a colour-bar test pattern that made every demo cold start look broken. The user decided to turn the intro off (2026-12-06); sync-lab keeps its static splash.

- **API added:** `getColorSchemePreference()` returns the stored choice (System, Light or Dark), as distinct from the effective scheme.

- **Upstream candidates** (listed in `docs/upstream-watch.md`): the `nitro-ui-runtime` splash hold releasing itself on a destroyed or reconfiguring Activity; the `nitro-ui-navigation` outgoing-picture hold, popped-screen capture, shared fade curve and scheme-following status bar fallback.

### From 2026-12-06 wave F (U58, U61, U83, U85–U89, U17, plus U81's late device helpers)

Merged into `feat/nitro-router-alpha` at `815f208`. Gate: build, typecheck, 1,131 router tests, style 43, todo-rest 26, chat 24, notes-offline 15, lint and format. The UI critic (Fable 5.2) passed it on UI grounds with the Android majors below unfixed; three review rounds (gpt-6-astra) closed every queue and transition finding.

- **Fix before the alpha is released (Android, dark mode)**
  - A release build of notes-offline shows a light grey sheet for about four frames between the splash and the first screen. Kitchen-sink, which has a splash theme, does not. Ruled out: the app theme (DayNight, no `windowBackground` override), the startup scheme call, the search bar and the JS splash overlay. Not yet checked: the core-splashscreen exit path without a splash theme, and the Nitro UI host's first frame.
  - A normal push sometimes shows about four frames of an empty content area before the screen draws.
  - After a live scheme switch, chip, checkbox and radio labels and the status bar icons in sync-lab's Android-only controls keep the old colours. The example screens repaint. Probably the Android side of the iOS default-text fix below.

- **Device results still open**
  - sync-lab harness: Android 183/187 (auth servers, and the `status-bar` next-frame test that also failed in waves D and E); iOS 183/190 (auth servers, Keychain `-34018`, notification permission). The iOS route-forms pop-to-root test fails because `history.go(-1)` on a tab reselect doesn't complete while a form guard is mounted. The iOS swipe-actions test regressed in wave F, though a swipe works by hand.
  - Not shot: the Android pull indicator in dark, dynamic colour under two wallpapers, the iOS chat composer (Keychain), iOS at the largest Dynamic Type, and the error screens in dark.
  - Sentry's transport crashed sync-lab once on iOS while sending cached envelopes on an invalidated session.
  - The Android tab bar transition fix was checked on a device for a normal push, push then back and push then switching tab. A push inside a modal, nested tabs and a stack unmounted mid-push are covered only by reading the code; the transition map has no explicit cleanup on stack detach, and a nested tab switch ends every transition.

- **Minor UI follow-ups:** the segmented control's selected label and missing Material check icon; the iOS action sheet floats over the tab bar instead of anchoring to its button; the iOS tab bar shows an empty glass capsule for a frame as it hides; the iOS bottom sheet Close button's margins; the Android tab bar draws through the gesture handle while it slides; the Android post-splash background is darker than the splash; todo-rest shows "No todos" when the load failed; sync-lab's custom theme mixes fixed container colours with scheme-following text; the upward menu flip on the last row is unexercised; a native row-removal animation (the one-frame collapse after delete) is out of the alpha.

- **Android "Primary" button in Settings (decided by the user, 2026-12-06):** keep each platform's native style, so it stays tonal on Android and filled on iOS. The critic had asked for a filled button on Android to match iOS.

- **How wave F differs from the plan** (implementation notes)
  - The durable mutation queue is the delivery path online too: a create the server fails while online is queued, retried with backoff and kept across a relaunch. A 4xx refusal other than 408 and 429 fails at once instead of holding up later writes.
  - `nitro-router/state` exports the queue scope, `connectOfflineMutations`, `cancelOfflineMutation` and `replaceOfflineMutation`. Only a cancel or delivery forgets a stored write: `remove`, `clear()` and garbage collection keep it. A cancel fences the write so no attempt starts after it returns; an attempt already sent can't be recalled. Cancelling an array saves once. A replacement swaps old for new in one save, and only replaces the last unfinished write in its scope, so it never overtakes a later write; otherwise it returns undefined and the app queues an ordinary write. Both warn once in development on a client that isn't connected.
  - todo-rest folds an edit into a create the server never stored, and a delete of such a todo cancels the create with the edits queued behind it.
  - The navigation patch ties the Android tab bar's push transition to the stack that started it; a tab switch, that stack's next commit or its incoming screen's removal ends it.
  - The renderer patch redraws mounted default-coloured `Text` when the default colour or size changes outside a React commit, which fixed iOS text keeping the old scheme's colour after a live switch.
  - Both patch changes are upstream candidates under the wrapper rule and are listed in `docs/upstream-watch.md`.

### From 2026-12-05 wave E (U57, U74, U59, U60, U16, U84)

- **iOS chat beyond login is unverified** — needs signed simulator builds (decision for the user)

  Sign-in in the chat example needs the Keychain, which fails on unsigned simulators (`-34018`). The chat list, a conversation and Settings were checked on Android only. The "1 Warning" Debug pill on iOS chat login reports that same Keychain failure and is left visible on purpose.

- **Device results still open**
  - The full sync-lab harness: iOS 153/159 and Android 152/156. The remaining failures are environmental (auth-adapter servers not running, Keychain and notification permission on the simulator, a background download needing `example.com`) or the order-dependent Android `status-orientation` test.
  - The iOS accessory's "Up next" loses the app tint in dark mode (moved to U87).
  - Silent pushes and live Turso Cloud remain undelivered on a device.

- **How wave E differs from the plan** (implementation notes)
  - The iOS back swipe had been off in every app since the Reduce Motion fade gave the navigation delegate an animator method. Wave E sets the animator only while Reduce Motion is on, and a swipe on a screen that prevents leaving now asks first, as AE40 specifies. Earlier device passes had counted a harness back action as a swipe.
  - Leave prevention (`usePreventRemove`, `onBeforeRemove`, `preventLeave`) works without `navigationFixes`, which now covers only the stack-reset fix.
  - `history.replace` into another outlet removes the replaced screen, so login no longer stays under the signed-in tabs. Only the innermost back-capable stack takes the back swipe.
  - Secure screens fail closed. iOS verifies its screenshot-blanking layer and covers the window when it can't. Requests combine per router, slots included. On Android a switcher-only screen gets an opaque cover window over its dialogs on pause.
  - Optional sync pushes before every scheduled pull and attempts a push at startup and reconnect regardless of the pending counter.
  - Purchase logging writes a fixed message and an error class (`store-unavailable`, `verification`, `delivery`), never the rejection; `purchases.lastError()` exposes the last refresh error code.
  - `nitro-router/testing` gains `withI18n`, `appSlots` and `renderRouter({ slots })`. The router ships a built-in catalog (Spanish leave dialog) under the app's.
  - The kitchen-sink, settings and chat examples copy their native projects from sync-lab's original template, because `nitro-ui` has no project scaffold. Each example's route tree is gitignored until the first bundle or native build.
  - Recorded gaps: `nitro-router/testing` can't simulate a foreground notification; the current locale can't be read outside React; setup writes the screen-capture permissions unconditionally (a `screenCapture` option, defaulting from source detection, is proposed for the Flyck split).

### From 2026-12-05 Turso binding decisions

- **Turso moves to a Rust core after the public `db` API is narrowed** — R174, R175, R177 and KTD31 (session-settled: user-directed, 2026-12-05 — chosen over a full Rust rewrite that keeps today's API, and over keeping the C++ binding)

  The narrowed `db` API is designed in the Flyck package split, where `@flyck/db` absorbs `@nitro-router/turso`, and the Rust rewrite runs inside `@flyck/db` after that. Until then the C++ installer for upstream's JSI host objects and today's `nitro-router/db` API stay unchanged. A compile spike (`chore/rust-turso-compile-spike`, `b2de8a7`, kept unmerged as the reference) built Turso's Rust crate at `ef0d49d` with sync and rustls + ring for iOS device and simulator and Android arm64, x86_64 and armv7, with no OpenSSL or aws-lc. Its stripped Android arm64 `.so` is 16.0 MiB, against 14.9 MB for upstream's stripped library in today's release APK.

- **Android Turso binaries need no stripping work** (closed)

  The vendored `.so` files (64–88 MB) are unstripped, but Gradle's release build strips them (arm64-v8a: 14.9 MB in the APK). Debug builds keep the full size. Native-crash symbolication needs the unstripped copies in `node_modules`, and `sourcemaps upload` sends only the paths passed with `--symbols`, so the docs should say so.

### From 2026-12-05 wave D (U52, U64, U66, U70, U71, U79)

- **Silent pushes have not been delivered on a device** — R136 and U52 (needs signed builds or FCM)

  The iOS simulator rejects background-only pushes (`UNErrorDomain 1401`), and Android has no FCM configuration. A static check confirms the iOS `application:didReceiveRemoteNotification:fetchCompletionHandler:` selector is exported and `remote-notification` is in `UIBackgroundModes`. The killed-app, foreground and deadline scenarios stay open.

- **Device results still open**
  - iOS Keychain flows (the kept session, cold-start unlock, enrollment change, auth adapter sign-in) need signed builds. They pass on Android.
  - On an Android sheet with unsaved edits, the swipe-down is blocked without a "Discard changes?" dialog, while Back asks. The Nitro UI patch blocks the drag.
  - Android 16 reports a dismissed PIN-recovery step as `cancel`, not `lockout`. The iOS phone keypad has no Return key, so a return on the last field can't submit there.
  - The screen-reader hiding under the lock and `FLAG_SECURE` ownership are covered only by source-level tests, so they need a VoiceOver and TalkBack re-check. On iOS, a toast window that appears after the lock is up is not hidden from VoiceOver, though the cover sits above it.
  - Five sync-lab usage strings have no Spanish translation yet.

- **How wave D differs from the plan** (implementation notes)
  - With the biometric lock on, a session's credentials sit in one biometric-protected vault item (`<storageKey>.protected`). `getToken()` and refresh wait for unlock. A plain `<storageKey>.session` keeps the user and expiry, so the app knows a session exists before unlock. This is accepted under R203.
  - While locked, a native lock window covers everything, sheets, dialogs and toast windows included, and the app beneath is hidden from VoiceOver and TalkBack. The app-switcher shield fails closed. A custom `lockRoute` gets no native cover.
  - A route runs its middleware (auth), then the biometric check, then `permissions`.
  - Face ID and permission usage strings go through one writer (`cli/usage-strings.ts`), localized from the catalogs. Extraction keeps them live. `InfoPlist.strings` files are bundled through Xcode's synchronized folder, and setup adds `knownRegions`.
  - Silent push handlers run only for data-only messages on Android, where a message counts as data-only when it has no title and no body. The handler holds an active runtime for each push.
  - `PreventRemoveData.byRouter` separates router-started removals from user gestures. Only router navigation is let through while a submit is pending.
  - Theme colours reach Tailwind and StyleX as `--color-theme-*` variables, filled from native colours at runtime. Custom theme tokens (spacing, radii) are not exposed. The styled `settings` example screens live in sync-lab's `/style-theme-lab` until U59 creates `packages/examples/settings`, and U59 must port them.

### From 2026-12-05 waves B and C (U62, U63, U65, U67–U69, U75–U78, U81, U82; U40, U41, U44, U45, U47, U48, U72, U73, U80)

- **Revoking telemetry consent keeps queued JS events** — R152, AE20 and U46 (user-decided 2026-12-05)

  After a revoke, the JS telemetry queue keeps its events and sends them on the next grant, as `consent.test.ts` expects. Nothing leaves the device while consent is false. Native Sentry reports are still deleted on revoke.

- **Simulator signing and a Play test track** — R135, R139 and U72 (decision for the user)

  Unsigned simulator builds cannot get an iOS push token or use the Keychain (`secureStore`, `-34018`). Android purchases need a Play test track. Until then these are n/a on device, and iOS StoreKit checks need an Xcode-launched run with `Purchases.storekit`.

- **Gaps against the contract, deferred**
  - R143: toast `blur` is a translucent fill, not a native material view. Nitro UI has no material view.
  - R124: setup does not yet generate a localized app name or permission strings (`InfoPlist.strings`, `strings.xml`) from the catalogs.
  - R251 and AE41: TalkBack focus moving to a pushed screen's header is unconfirmed (the emulator had no text-to-speech engine), and VoiceOver cannot run in the Simulator.

- **Device results still open**
  - Android `status-orientation` "useScreenOptions hides the bar" fails intermittently, only in full-suite harness runs.
  - Devtools "Send test push" targets `simctl … booted` and `adb` without `-s`, which is ambiguous with several devices running.
  - The devtools Telemetry and Accessibility panels were not checked on device, because port 8790 was held by another dev server.
  - Under Reduce Motion, iOS screens close with the back button only, because no interactive back swipe exists with the fade transition. (Corrected 2026-12-05: an earlier note said the swipe used UIKit's interactive pop, which was never true. Giving the navigation delegate an animator method had turned the back swipe off for every app; the fix in wave E sets the animator only while Reduce Motion is on.)
  - iOS 27 adds a full-screen `_UIFloatingBarContainerView` ("Toolbar") accessibility node to every screen, as in stock apps. It is not ours, and it is left alone unless VoiceOver lands on it.
  - Spotlight's own search UI cannot be driven by agent-device, and universal and App Links were not checked against a hosted domain.

- **How waves B and C differ from the plan** (implementation notes)
  - Hermes lacks `Intl.PluralRules` and `Intl.RelativeTimeFormat`. The i18n entry loads the `@formatjs` polyfills only when they are missing, with data for the configured locales only.
  - Consumables need `purchases.deliver(transaction)`, which must credit idempotently by transaction id. A purchase is finished only after delivery resolves, and an undelivered one is offered again. `buy` of a consumable without `deliver` rejects.
  - `requireEntitlement` opens the paywall whenever the store gives no fresh answer, even after an earlier grant. Locally known expired grants are dropped at their deadline.
  - Notification actions go through the same URL policy as `openUrl` (`router.resolveIncomingUrl`), and the target's `beforeLoad` and middleware run before `onAction`. A refused action is dropped silently. One focused window owns each notification event.
  - A user change resets flags to their defaults until the new user's fetch answers. Experiment variants are not pinned across users, and the cache records its owner.
  - `navigate({ toast })` is typed on `router.navigate` only, not `useNavigate()`, because router-core's navigate options cannot be augmented.
  - Android has no system search results list, so `spotlight.openResult(href)` is Android-only. Play has no running-app refund callback, so ownership refreshes every 30 s while observed and on foreground.
  - Nitro UI patches added in these waves: `nitro-ui-dev` (flush saved dev bundles, reject empty ones), plus `nitro-ui-navigation` changes (sheets close with their stack, reduced-motion fades, the interactive pop) and the gesture fix (a throwing `@objc` action no longer crashes iOS).
  - Type tests register on `nitro-router`. Registering on `@tanstack/router-core` together with the `toastRoot` registration collapsed every registered type.

### From 2026-12-04 wave A (U39, U43, U46, U50, U51, U53–U56)

- **App backends must de-duplicate offline replays on `context.meta.offlineMutationId`** — R173, R184 and U53 (implementation note for the docs, U17)

  Offline mutations stay stored until the server acknowledges them and keep a stable id across retries and restarts. A replay after a kill can therefore reach the server twice, and the server must treat a repeated id as already applied.

- **Whether simulator builds sign ad hoc so `aps-environment` is embedded** — R135 and U43 (decision for the user)

  CLI simulator builds run with `CODE_SIGNING_ALLOWED=NO`, so `getPushToken()` fails on the iOS simulator. Signing would need a `bun patch` of nitro-ui-cli.

- **Wave A device results still open** (tracked in the wave A follow-up)
  - On Android, finishing the Activity during a `finishInBackground` job still loses the job, even with the runtime-host lifetime fix.
  - The Debug dev bundle crashes on start, because seroval (pulled in by router-core) reads `.description` from a well-known `Symbol` that Hermes lacks. Release builds tree-shake it away.
  - The Android emulator cannot resolve DNS, because the host's Tailscale resolver does not reach it. This blocks the Android network, telemetry-delivery and transfer scenarios.

- **How wave A differs from the plan** (implementation notes)
  - Turso ships only an arm64 iOS simulator slice, so apps using `nitro-router/db` exclude x86_64 for the simulator. The `setup` docs must say so.
  - Turso sync goes through a `bun patch` of `@tursodatabase/sync-react-native@0.8.4` that accepts an injected HTTP implementation. The global `fetch` is never replaced, and the patch is an upstream proposal for Turso.
  - Nitro UI's runtime has no `crypto.getRandomValues`, so `nitro-router/db` installs one backed by a native `SecureRandom` module.
  - Offline (U53) persists paused mutations in a native `DurableStore`, while telemetry and `mmkvCollectionOptions` use nitro-mmkv. The review judged the duplication acceptable.
  - The FCM messaging service is copied into the app by `setup`, because Nitro UI's runtime project has no Firebase dependency, and hands messages to JS through `NitroRouterPush`. The FCM path has not been compiled against a real Firebase project.
  - Telemetry spans end on native state acknowledgement rather than transition end, cold start uses process start and display ticks, and native-dispatched JS errors are not yet observed. The native error observer moves to U47.
  - i18n extraction from the `{ t }` argument of option functions moves to U41, and the release-bundle id check to U40.
  - Turso Cloud push and pull conflict semantics remain unknown, because they live in Turso's prebuilt Rust SDK.

### From 2026-12-04 part 6 run (U49, U42, U33–U36, Android catch-up)

- **What Android back closes when the player slot is open** — R61, R9 and KTD14 (decision for the user)

  Back currently closes the player before popping the main screen. The plan's recommendation was that system back pops the main `children` outlet first.

- **`openWindow` on Android phones** — R96 and U26 (decision for the user)

  With the template's `launchMode="singleTask"`, "open in a new window" stays in the same window, yet `openWindow` reports success. The options are changing the launch mode in `setup`, adding a separate document activity, or returning `false` where a second window cannot open.

- **`useCanGoBack()` after a cold deep link** — R39 (decision for the user)

  At a cold-start `/notes/42`, `useCanGoBack()` returns `false` although back goes to the home screen beneath it.

- **Whether the plugin generates an Android keep file for drawables looked up by name** — U19 and U25 (decision for the user)

  Release builds drop drawables an app looks up by name unless a keep entry lists them.

- **How part 6 differs from the plan** (implementation notes)
  - Breaking changes: `Picker` is now the menu picker and `variant="segmented"` gives the segmented control. `HeaderBarItem.title` is required and `icon` optional.
  - The colour options and separate bar items added to the nitro-ui-navigation patch join the upstream PRs (U18).
  - There is a gap of about 1.5 seconds with no logo between the Android system splash and nitro-router's overlay.
  - A cancelled back swipe cannot be driven by the device tools, so only the harness covers it.
  - Candidate learnings not yet written: nested-stack detach on Android, the missing app icon for Live Updates, fixed view ids, and release builds dropping drawables looked up by name.

### From 2026-12-04 part 6 catch-up (Android UI and iOS re-checks)

- **Android catch-up passed on the emulator** — U3 matrix (push, router and system back, rapid pushes and backs, cross-tab push into a never-visited tab, player slot, redirect, warm and cold deep links), modal, sheet, prevent-remove, split, AE1, AE3, AE4, AE7, AE11, F3, F4, `tabBarBadge`, U24 shortcut, U25 Live Update, U30 overlay and Linking commands, U38 launch-URL replay, U32 controls. iOS: U8 split and U38 replay pass. Evidence: `/tmp/nitro-router-evidence/part6/`.
- **Fixed during the catch-up** — system back from a pushed tabs screen crashed in `NavigationStack.removeFromParent` (nitro-ui-navigation patch); the Android splash intro rendered black and the overlay logo was smaller than the launch icon; Android Live Updates failed when the app declares no `android:icon`.
- **What Android back pops with a slot stack open (decision for the user)** — back currently pops the most recently pushed slot stack (the player) before the main outlet. The part-1 review recommendation (back pops the main `children` outlet) has not been adopted.
- **`openWindow` on Android (decision for the user)** — with the template's `launchMode="singleTask"` the new-document intent lands in the existing task, so no second window opens, yet `openWindow` resolves `true`. Options: `launchMode="singleTop"` or a separate document activity, or have the opener report `false` on phones.
- **`useCanGoBack()` after a cold deep link** — reads `false` at `/notes/42` while native back pops to the hydrated `/` beneath it.
- **Android splash gap** — about 1.5 s of background without the logo between the system splash and the overlay while the overlay image decodes.
- **Not driveable** — a held-then-cancelled predictive-back swipe: agent-device has no held edge drag, so the harness alone covers it.
- **sync-lab Native UI** — the control row overflows on a phone, and the header's Share and More items are in the accessibility tree but not drawn (U49).

### From 2026-12-04 part 5 run (U38, U30, U24, U25, U26, U31, U32)

- **Android UI scenarios have not run since part 3** — Verification Contract (blocked on devices)

  Stale agent-device sessions from finished runs held the Android emulator and the first iPhone simulator for all of part 5. Only the Android harness (47/47) and builds ran. The catch-up still owed covers:
  - U3's sync matrix
  - navigators, modals and split layouts
  - slots (AE11)
  - header items, AE1 and `tabBarBadge`
  - the AE3 and AE4 event order
  - F3, F4 and AE7
  - the splash
  - U24 shortcut taps
  - U25 Live Updates
  - U26 on Android

- **Separate native bar items and a bottom toolbar: patch nitro-ui-navigation** — R110 and U49 (decided by the user on 2026-12-04)

  The nitro-ui-navigation `bun patch` gains separate `UIBarButtonItem`s and Material top-bar actions, plus a bottom toolbar option, and these join the upstream PRs (U18).

- **Android components use Material Views, not Compose** — U31 and U33–U36 (decided by the user on 2026-12-04; Compose can be revisited per component later)

  Compose could not be measured, because Nitro UI's Gradle project lacks the Compose compiler plugin. Material Views measured 231 ms for a List of 100. On iOS, SwiftUI hosting was about 15 times slower to lay out than UIKit (159–229 ms against 40–51 ms for 100 rows), so U32 uses UIKit and Material Views:

  | Component | iOS | Android |
  |---|---|---|
  | Button | `UIButton` | `MaterialButton` |
  | SegmentedControl | `UISegmentedControl` | `MaterialButtonToggleGroup` |
  | Menu | `UIButton` with `menu` | `PopupMenu` |
  | ContextMenu | `UIContextMenuInteraction` | long-press `PopupMenu` |

  On Android, every component in U33–U36 uses Material Views, matching UIKit on iOS.
  SwiftUI stays an option only for one-off controls outside lists.

- **How part 5 differs from the plan** — U24, U25, U26, U30, U38 (implementation notes)
  - `openUrl` accepts bare app paths, and `linking.filter` now receives them too. This behaviour change must be documented.
  - Widget and Live Activity sources ride in a `nitro-router-source=<source>.<install token>` query parameter, trusted only with the per-install token. Android shortcut and window intents need the token or a static href that `setup` lists.
  - The app's widget extension must mirror `NitroRouterActivityAttributes`. The Android Live Update reads `title`, `text` and `progress`. Android widget receiver metadata is app-owned and not written by `setup`.
  - App Group data cannot be shown on the simulator, because CLI builds are unsigned (see `docs/solutions/developer-experience/simulator-builds-unsigned-and-debug-reload-opens-launcher.md`).
  - Each window keeps its own launch URL, and `takeInitialUrl` takes a window id. A new iPad scene opens full-screen. On Android, the template's `launchMode="singleTask"` probably blocks a second task (untested).
  - A devtools relaunch in Debug stops at Nitro UI's dev-server launcher and needs one tap.
  - Restore replay still animates, because native has no per-push animation switch. The splash covers the replay instead.
  - Not verified on a device: Handoff and Spotlight continuation, ContextMenu long-press, and the U38 launch-URL replay check.
  - The separate simplify pass did not run. Left for later: shared plist and marker-block helpers in `cli/`, a `parseAppMessage` helper, and dropping closed windows' Android URL stores.

### From 2026-12-04 part 4 run (U37, U14, U15, U21, U22, U23, U27)

- **Default for `restoreState.maxAgeMs`** — R82 and U23 (decision for the user)

  It currently has no default, so restored state never expires. A common choice is 24 hours.

- **Whether `orientation: 'portrait'` allows upside-down** — R88 and U22 (decision for the user)

  It does now. iOS excludes upside-down on iPhone by default, so the recommendation is to exclude it.

- **The new public `proceed()` on before-remove events and `usePreventRemove`** — R21 and U37 (confirmation for the user)

  It approves a blocked removal later, removing that screen only if it is still on top.

- **How part 4 differs from the plan** — U14, U15, U21, U22, U23, U27 (implementation notes)
  - U14: "push first" and "always wait" are `pendingMs` set to `0` and `Infinity`, not a new option.
  - U15: stack building lives in `outletLayout.ts` and `outletHistory.ts` (no `buildStack.ts`). The launch URL and restored state are kept rather than handed over once, because Debug builds run JS twice at launch. Universal links, App Links and reduce motion are not yet checked on a device. sync-lab tested F3 with `/account` and AE8 with its `a`/`b` tabs, and U16's example app uses the plan's literal routes.
  - U21: only `sceneDidBecomeActive` can call `super`. The router follows the last connected window, and TanStack's `focusManager` is global, so the last router created drives it.
  - U22: a second patch, of `nitro-ui-renderer`, was needed and joins the upstream PRs. Stack and tab controllers resolve the innermost visible screen instead of using `childForStatusBarStyle` forwarding. Split layouts and sheets do not apply these options.
  - U23: a separate `NavigationState` native spec carries a `version` field and href validation. Replay pushes screens with animation.
  - U27: a nested stack inside a screen that is not its parent's first can still take Back first. An occasional relaunch crash, "host detached" in `HybridImageLoader`, was seen on Android.
  - See `docs/solutions/developer-experience/bun-patch-loses-edits-and-reformats-nitrogen-output.md` before editing patches.

### From 2026-12-04 part 3 run (U8–U13, U19)

- **Name of the gated-features opt-in** — KTD10 (decision for the user, before U17 documents it)

  U13 shipped it as the router option `navigationFixes`, default off, and sync-lab turns it on.

- **R70's reduce-motion skip has no platform signal** — R70 (splash intro) and U19 (decision for the user)

  Nitro UI 0.3.0 has no reduce-motion API, so `respectReduceMotion` currently does nothing. The default is for U15 to add a reduce-motion query to nitro-router's own native module, which the splash latch then reads.

- **A slot's default screen shows a stray stack bar titled "Screen"** — U8 (decision for the user)

  The default is for slot stacks to hide the header on `default.tsx` unless its `screen` options set one.

- **R13 is only partly met** — R13 (component options under every ancestor layout) and U10

  Header components see `__root`'s providers and their own route's params, but not providers from pathless layouts rendered inside the screen. Closing it needs header items rendered inside each ancestor layout's tree.

- **How part 3 differs from the plan's mechanisms** — KTD5, KTD8 and U19 (implementation notes)
  - U9's scan feeds the generator a mirror of the routes folder rather than a virtual route list. The generated tree drops `@ts-nocheck` so the variant check reports, and apps set `moduleSuffixes: [".ios", ".android", ""]`, so a route that has only an `.android` file still type-checks (Bun warns it does not support `moduleSuffixes` yet).
  - U8 types slot routes by path (`RouteSlots`), not through `Register`. Slot route files call `createFileRoute("/@player/queue")`, and ancestor layout loaders run again inside each slot router.
  - U19's Android video uses `VideoView`, not Media3, because Nitro UI's module linking has no hook for extra Gradle dependencies. The CLI replaces an empty `UILaunchScreen` with `UILaunchStoryboardName`, and the bare `nitro-ui bundle` command now needs `--asset-catalog`.
  - Patch limits: the iOS long-press back menu is not blocked, a dragged prevented sheet on Android does not report the attempt, sheets in split layouts lack header items, and unpatched apps get no header items.
  - Untested: U8's split-layout simulator check, and Android back with several slot stacks.
  - A running `nitro-ui start` keeps the old router plugin in memory after `apps/router/dist` is rebuilt (see `docs/solutions/developer-experience/stale-dev-server-keeps-old-router-plugin.md`).

### From 2026-12-04 part 2 run (U29, U4, U5, U20, U6, U7, U28)

- **Component screen options need `headerRight` support that nitro-ui-navigation 0.3.0 lacks** — R13 (component options under `__root`), U6, U10 and U32 (decision for the user)

  U6's "provider readable from `headerRight`" scenario could not be built. The default for U10 is to add component header items to the nitro-ui-navigation `bun patch` and send it upstream with the other screen-controller changes, per the patch-and-upstream decision.

- **Whether a process env variable whose text equals a file value counts as an override** — U20 (decision for the user)

  Bun copies `.env` files into `process.env`, so the plugin now treats an identical value as Bun's copy, and the platform file's precedence holds. An explicit CI override with the same text therefore no longer wins over a platform file.

- **Known limits of the current navigators and harness** — U7 and U28 (implementation notes for later units)
  - Each tab needs its own layout route (`_tabs/a/route.tsx`), and only one tabs layout per app is supported.
  - Stack screens share one screen name keyed by native key. Tab screens use route ids.
  - An app that cold-starts on a modal route shows it as a plain page. U15 must present it as a modal.
  - A tabs screen can briefly show another tab's content while a load is pending.
  - Optional `{-$param}` segments resolve to the wrong outlet.
  - `expectInSync` compares against the container's JavaScript state, because Nitro UI has no native inspection call.
  - `openUrl`, `killAndRestore` and `setAppState` arrive with U15, U23 and U21.
  - The split layout shows the title "Screen" on its first mount.
  - Missing tests: the socket adapter's reconnect and error paths, lifecycle on tab switch and replace, `import.meta.env` inlining, `dismissSheet`, and `expectInSync`'s location-mismatch branch.
  - The devtools bus accepts clients that send no `Origin`, which is acceptable on localhost in development and must be reviewed before the docs recommend remote use.
  - `Route.Link` types targets from `string`, so relative-path typing is lost.
  - `apps/router` turns off `exactOptionalPropertyTypes`, because Nitro UI's TypeScript source does not compile with it.
  - Extra exports `./internal` (for sync-lab) and `./devtools-panel` exist.

### From 2026-12-04 part 1 run (U1–U3)

- **How to gate or document default behaviour on stock nitro-ui-navigation 0.3.0** — Goal Capsule stop condition, KTD10 (gated opt-in) and U3 (decision for the user, needed before U16 and U17)

  Apps without the #932 patch lose rapid router pushes, because UIKit reports spurious pops and the stack returns to the list. Push-pop-push loses the navigation, and replacing a stack's only screen keeps showing the old screen (the #955 shape, hit by a slot following its parent). Router and native still agree afterwards, but the user's navigation is lost. Options are documenting these as known alpha issues with the patch as the workaround, or widening the KTD10 opt-in to cover them.

- **Whether 300 ms is the right quiet period before the reconciler resyncs from native** — KTD3 (advisory)

  Shorter resyncs recover from spurious pops faster but risk cutting off a slow real transition. 300 ms passed U3's matrix.

### From 2026-12-04 review

- **(Resolved 2026-12-04: folded into KTD3 and U3)** **Two queued router pushes can be misread as a user pop** — Planning Contract, KTD3 (native wins, measured against what the reconciler last dispatched) and U3 (history-sync prototype) (P1, whole-doc cross-model, confidence 75)

  An intermediate native state between two in-flight reconciler actions differs from the single final expected state. KTD3 would classify it as native-initiated, cancel the pending navigation and desync router and native. U3's own scenario expects the opposite.
  Change: the reconciler keeps the ordered list of native states it expects from in-flight actions, and consumes them as `onStateChange` acknowledges them. A state counts as native-initiated only when it matches none of them.

- **A deep-linked detail screen may have no list screen beneath it** — Product Contract AE8 (deep link builds `/notes` beneath `/notes/42`) and U15 (deep links and launch) (P1, whole-doc cross-model, confidence 75)

  In file routing, the list is usually the stack layout's index route, a sibling of the detail rather than its parent. "Hydrate the target's parent entries" therefore builds no list screen, and back from the deep-linked detail has nowhere to go.
  Change: a stack navigator's stack starts with its layout's index route when one exists. Deep-link and cross-outlet stack building put that index entry beneath any non-index target. U15 adds a test for the sibling index and detail case.

- **Three requirements read as on by default while the plan ships them off** — Product Contract: R35 (redirect resets the stack), R21 (cancellable removal) and R39 (deep links build full stacks) (P2, coherence, confidence 75)

  R35 says "by default", but KTD10 (the gated-features opt-in) ships it off until Nitro UI releases the fixes. A reader of the requirements would expect protected screens to be unreachable in the alpha.
  Change: each of the three requirements names the opt-in as its condition while the upstream fixes are unreleased, and R35 states the replace-only behaviour when the opt-in is off.

- **Slot navigation flow skips the middleware the requirements run** — Product Contract, F5 (navigate inside a slot) (P2, coherence and security-lens, confidence 75)

  F5 says only the slot's own middleware runs. R31, R32 and R49 (layout, ordered and global middleware) and KTD8 (as corrected in this review) run global and ancestor-layout middleware on every slot navigation. Read literally, F5 would skip auth guards on slot loaders.
  Change: F5's steps say global middleware, then the ancestor layouts' middleware, then the slot's own middleware and loaders run, and the main area's loaders do not.

- **Which name sets a tab's badge** — Product Contract, AE2 (per-navigator option typing) and R16 (React Navigation option names) (P2, coherence, confidence 75)

  AE2 has the tab route set `tab: { badge }`, while R16 and the settled naming decision use React Navigation's `tabBarBadge`. The type tests in U10 pass or fail depending on which name is built. Recommendation: the tab route sets `tabBarBadge` in its own `screen` options, and AE2 changes to match. Keeping `tab: { badge }` would be a deliberate exception to the naming decision.

- **Whether transition and tab-press events ship in this alpha** — Scope Boundaries, Outstanding Questions and U12 (native events): R20 (transition events) and R22 (tab press and long press) (P2, coherence, confidence 75)

  These two requirements are listed as deferred follow-up work, as an open question and as typed-but-silent options in U12, so the alpha's supported surface is unclear. Recommendation: ship the typed options documented as not yet firing, and record both requirements as known alpha gaps. The other option is patching the events into nitro-ui-navigation upstream like #932 and #933.

- **How split layouts behave on phone-width screens** — Product Contract R6 (navigator option) and R65 (slots in split navigators), and U7 (native navigators) (P2, design-lens, confidence 75)

  Phones are the primary target, and the plan does not say whether a split layout collapses to one pane at compact width, which pane shows first, or how `@sidebar` and `@detail` stacks merge. The answer changes the reconciler's expected native state. Recommendation: follow nitro-ui-navigation's native split collapse behaviour, where detail stacks over the sidebar at compact width, and add a compact-width simulator scenario to U7 and U8.

- **What Android back pops when several slot stacks are visible** — KTD14 (cross-outlet navigation), R9 (native back keeps state in sync) and R61 (slots keep their own stacks) (P2, design-lens, confidence 75)

  With a mini-player slot and the main area both deeper than their roots, system back has no stated target, so U8 and U16 cannot test against an expectation. Recommendation: system back pops the main `children` outlet, and a slot's stack pops only through its own header back or gesture.

- **What the splash does when there is no intro and the first loader hangs** — Product Contract R40 and R68 (splash configuration) and U19 (P2, design-lens, confidence 75)

  `maxDurationMs` caps an intro. With only the static layer configured, a first loader that hangs on a bad network keeps the app on the splash screen with no way out. Recommendation: apply a default cap (for example 3 s) to the static layer too. After it, the first route's pending screen shows, and a loader failure fades to `__root`'s error screen.
