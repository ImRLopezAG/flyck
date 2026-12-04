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

- **Objective:** A Nitro UI developer adds files under `src/routes/` and gets a native iOS and Android app with stacks, tabs, split views and parallel slots, typed links and params, route data loading, auth guards and deep links, written with TanStack Router's `createFileRoute` API and configured entirely from `app.json`, `src/router.tsx` and an optional `src/app.ts`.
- **Means:** `@tanstack/router-core` resolves what to show; nitro-ui-navigation's native navigators show it, kept in step by a slot-aware navigation history and a reconciler (KTD1, KTD2). A nitro-router bundler plugin generates the route tree (KTD5).
- **Release:** alpha. Pre-1.0 Nitro UI is pinned exactly (KTD9).
- **Product authority:** this plan. Decisions marked `session-settled:` in Key Decisions and Key Technical Decisions are final.
- **Stop conditions:**
  - U3's exit criteria fail on the iOS simulator. Stop and report before starting U4 or any later unit.
  - U3's unpatched run shows ungated default behaviour failing on stock Nitro UI 0.3.0. Report which behaviours fail, and let the user decide how to gate or document them before U4.
  - Research or execution shows a `session-settled:` decision cannot work. Stop and report; do not work around it.
  - Any action that publishes outside this repo, such as opening the upstream PRs in U18. Ask first.
  - Committing. Commit only when the user asks.
- **Execution profile:** nitro-router lands as one branch and one PR in this repo, opened only when the user asks. The #932 and #933 fixes also go to margelo/nitro-ui as two separate upstream PRs (U18). That repo is separate, so this is not a split of this PR.
- **Who finishes:** `ce-work` executes the units in order. The user approves commits and the upstream PRs.
- **Open blockers:** none for planning. Released upstream fixes for #932 and #933 gate making R21, R35 and R39 the default (KTD10).

---

## Product Contract

Product Contract preservation: changed R2, R32, R37, R38 and R40, and added R46–R65, to record the user-directed decisions on configuration, entry files, platform variants and parallel routes. Also added the #955 and missing-native-event dependencies, and changed the release wording to alpha. Other requirements are unchanged.

### Summary

`nitro-router` is a mobile-only router package for Nitro UI, released as an alpha. Route files use TanStack Router's `createFileRoute`, extended through module augmentation with native navigator, screen option, native event, middleware and slot options. Apps configure it through plugin options in `app.json`, a Start-style `src/router.tsx` and an optional `src/app.ts`. It ships in a Bun + Turborepo monorepo with a docs site and example apps.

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
- **nitro-router ships its own small Nitro module for incoming URLs** rather than waiting on an upstream Nitro UI change. Governs R37.
- **Upstream bugs are fixed upstream, not worked around in nitro-router.** Features they block stay gated until the fix ships. Governs R21, R35, R39.
- **The #932 and #933 fixes are developed as `bun patch` patches of nitro-ui-navigation applied in this workspace's example apps, then sent upstream as two PRs, #932 first.** nitro-router never forks the native stack, and an app-level patch covers only the app it is applied to, so R21, R35 and R39 stay gated in nitro-router until the upstream release. Governs R21, R35, R39, R43. (session-settled: user-directed — chosen over waiting for upstream before prototyping, and over forking the native stack into nitro-router: the prototype needs working resets now, and a fork would diverge from Nitro UI)
- **This release is an alpha.** Governs R41. (session-settled: user-directed — chosen over calling it a first stable version: Nitro UI itself is pre-1.0 and several features are gated on upstream fixes)
- **Build-time configuration is JSON options on the plugin's `app.json` entry; there is no `vite.config` and no TypeScript app config.** Nitro UI's app config schema drops unknown top-level keys and offers apps only `bundler.plugins` entries. Governs R2, R46, R47. (session-settled: user-directed — chosen over a `vite.config` or an `app.config.ts`: Nitro UI exposes neither to apps)
- **Entry files mirror TanStack Start:** `src/router.tsx` exports `getRouter()`, an optional `src/app.ts` exports `appInstance = createApp(...)`, and the generator appends the `Register` declaration. nitro-router owns the app root. Governs R48–R52. (session-settled: user-directed — chosen over users writing `declare module` and rendering a `RouterProvider` themselves: matches Start, and lets nitro-router own launch URL, splash and navigator mounting)
- **Route files may have `.ios` and `.android` variants, and platform suffixes resolve for every app import.** A route that exists on one platform only becomes a not-found stub on the other by default. Governs R53–R59. (session-settled: user-directed — chosen over no platform files, and over Expo Router's rule that a shared file must always exist: Nitro UI has no web target, so a shared file is not needed)
- **Parallel routes (slots), modelled on Next.js, are nitro-router's first original API.** Intercepting routes are out. Governs R60–R65. (session-settled: user-directed — chosen over modelling side panes and persistent players as hand-wired screens: slots give each pane its own typed routes, stack, loaders and errors; native `presentation: 'modal'` already covers interception's main use)

### Actors

- A1. App developer: writes route files, layouts, slots, middleware, `router.tsx`, `app.ts` and screens in a Nitro UI app.
- A2. App user: taps, swipes back, switches tabs and opens deep links on a device.
- A3. Operating system: pops screens (back gesture, Android back), delivers launch and incoming URLs.
- A4. Nitro UI dev server and bundler: runs the route generator plugin and reloads on file changes.

### Requirements

**File-based routing and generation**

- R1. Routes are declared as files under a configurable routes directory using TanStack Router's file conventions (`__root`, pathless `_layout`, `$param`, groups, index routes).
- R2. A Nitro UI bundler plugin, registered in `app.json` `bundler.plugins` as `"nitro-router/plugin"` or `["nitro-router/plugin", { ...options }]`, generates the route tree and regenerates it when route files are added, changed or removed while the dev server runs.
- R3. The generated tree imports `createFileRoute` and related APIs from `nitro-router`, never from `@tanstack/react-router`.
- R4. The package depends on `@tanstack/router-core` and never requires `react-dom` or `@tanstack/react-router` at runtime.
- R5. Route options extend `createFileRoute` through module augmentation, so all standard TanStack route options keep working with their TanStack meaning.
- R46. Build-time settings are JSON options on the plugin entry: `routesDirectory`, `generatedRouteTree`, `routeFileIgnorePrefix`, `platformRoutes`, and optional `routerEntry` and `appEntry`. No other config file is read.
- R47. `routeTree.gen.ts` is written to disk so the editor and `tsc` see the route types.

**Entry and app root**

- R48. `src/router.tsx` exports `getRouter()`, which returns `createRouter({ routeTree, context, ...options })` accepting TanStack's router options (`defaultPreload`, `defaultPendingMs`, `defaultPendingMinMs`, `defaultPendingComponent`, `defaultErrorComponent`, and so on).
- R49. An optional `src/app.ts` exports `appInstance = createApp(() => ({ middleware, linking, splash }))`: global `middleware` that runs before every navigation ahead of route middleware, `linking: { prefixes, rewrite }`, and `splash: { holdUntilFirstNavigation }`.
- R50. Developers never write `declare module` for nitro-router. The generator appends to `routeTree.gen.ts` a `Register` declaration on `nitro-router` whose `router` type comes from `getRouter` and whose `config` type comes from `appInstance.getOptions`, so links, hooks and middleware context are typed.
- R51. nitro-router owns the app root: it calls `getRouter()`, applies `app.ts`, reads the launch URL, holds the splash screen and mounts the navigators. Developers do not render a router provider.
- R52. The app's entry file is a one-line `src/index.tsx` that imports `nitro-router/entry`.

**Navigators**

- R6. A layout route selects its native container with a `navigator` option: `stack`, `tabs` or `split`.
- R7. Children of a navigator layout become that navigator's screens; a child of a `tabs` layout becomes a tab with its own independent stack history.
- R8. A layout can set `screenOptions` as defaults for all its child screens.
- R9. Native-initiated navigation (back gesture, Android back button, sheet dismissal, tab switch) updates router state so router location and native screens never disagree.
- R10. Router-initiated navigation maps to the native action that matches the target: push, pop, tab switch, modal or sheet presentation, or stack reset.
- R11. A leaf route with `presentation: 'modal'` or `'sheet'` is presented over the nearest root stack.

**Platform route variants**

- R53. A route file may have `.ios.tsx` and `.android.tsx` variants alongside or instead of a shared `.tsx` file. In each platform build the platform file wins over the shared file. Layouts may have variants too.
- R54. Each platform bundle contains only that platform's route tree. The on-disk `routeTree.gen.ts` describes both platforms for types.
- R55. A route's variants must agree on path, params and search types, and `navigator`. A mismatch is a type error. Component, screen options, loader, middleware and events may differ.
- R56. A route with variants for both platforms needs no shared file.
- R57. The plugin option `platformRoutes: 'error' | 'notFound'` governs a route that exists on one platform only. With the default `'notFound'`, the other platform gets a route that throws `notFound()`, so typed links and deep links still work and that platform shows the not-found screen.
- R58. With `platformRoutes: 'error'`, a one-platform route fails the dev server and the build with a message naming the file and the ways to fix it.
- R59. `.ios` and `.android` suffixes resolve for every app import, not only routes. The docs show the `tsconfig` `moduleSuffixes` setting that makes the editor resolve iOS files by default.

**Parallel routes (slots)**

- R60. A `@name` folder under a layout defines a named slot. It is not a URL segment. A layout's `children` is its implicit slot, and the layout reads its typed slots with `Route.useSlots()`.
- R61. Each slot keeps its own active route and stack. In-app navigation changes only the slot it targets, and other slots keep their current screens.
- R62. On cold start or a deep link, a slot the URL does not match renders that slot's `default.tsx`. A named slot that can be unmatched must have a `default.tsx`, or generation fails.
- R63. Each slot has its own pending and error states.
- R64. `navigate({ to, slot })` and the matching `Link` prop target a slot, and are type-checked against that slot's routes.
- R65. Slots work inside `split` navigators (for example `@sidebar` and `@detail` columns), and as persistent UI with its own stack (for example a mini player).

**Screen options**

- R12. A route can set static `screen` options, either as an object or as a function receiving typed `params` and `loaderData`.
- R13. Option values that are components (`headerTitle`, `headerRight`, …) render inside the route's match context, so they can call that route's hooks.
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
- R32. Global middleware from `app.ts` (R49) runs first, then route middleware runs parent to child and in array order. All of it runs before any loader, on every navigation into the subtree including back navigation.
- R33. Context added through `next({ context })` is typed in the route's and all descendants' `beforeLoad`, `loader` and components.
- R34. Throwing `redirect()` or `notFound()` from middleware stops the chain.
- R35. A middleware redirect resets the native stack and tabs by default, so the user cannot swipe back into a protected screen.
- R36. A redirect can instead present its target as a modal (`presentation: 'modal'`) over the current stack.

**Deep links and launch**

- R37. The app reads the URL it was launched with and receives URLs while running, on iOS (custom scheme and universal links) and Android (custom scheme and app links), for the prefixes listed in `app.ts` `linking.prefixes`.
- R38. Incoming URLs pass through the `app.ts` `linking.rewrite` and TanStack URL rewrites before matching, so external URL shapes can map to internal routes.
- R39. A deep link builds the full native stack for the target (for example list then detail), not only the target screen.
- R40. On cold start, when `app.ts` sets `splash.holdUntilFirstNavigation`, the native splash screen stays visible until the first navigation, including middleware and blocking loaders, resolves.

**Workspace, docs and examples**

- R41. The repository is a Bun workspaces + Turborepo monorepo with `apps/router` (the `nitro-router` package), `apps/docs`, `packages/examples/*` and `packages/ts-config`, following the layout and tooling of the loom repository.
- R42. The docs site covers installation, `app.json` plugin options, entry files, file conventions, platform variants, navigators, slots, screen options, events, middleware, data loading, deep links, and migrating from Expo Router.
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
  - **Steps:** Splash stays up (R40). The URL passes through rewrites (R38). `_authed` middleware throws `redirect({ to: '/login' })` (R34). The stack is reset to `/login?from=…` (R35).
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

### Success Criteria

- The example in R43 runs F1–F5 on the iOS simulator and the Android emulator with router location and native stack in agreement after every step.
- A developer familiar with TanStack Router or TanStack Start can write `router.tsx`, `app.ts` and a route file without reading native-specific docs beyond navigators, slots and screen options.
- `ce-work` can execute this plan without inventing behaviour for navigation sync, options precedence, middleware semantics, slots or deep links.

### Scope Boundaries

**Deferred for later**

- Devtools (a panel served by the dev server instead of DOM devtools).
- Code-based route trees as a documented, typed path; they work through router-core but lose navigator typing (R15).
- Shared element transitions driven from route options.
- Automatic code splitting per route.
- Serving the app entry as a virtual module from the plugin instead of the one-line `src/index.tsx` (R52); unverified against Nitro UI's entry resolution.

**Outside this product's identity**

- Web, SSR and any DOM rendering (R44).
- Server functions and RPC (R45).
- Generating native projects; Nitro UI commits `ios/` and `android/`.
- An Expo Router compatibility layer.
- Intercepting routes (`(.)x`); native `presentation: 'modal'` covers their main use.

**Considered and not built**

- A settle timer that delays router-driven native changes to dodge overlapping iOS transitions. The #932 patch removes the cause, and a timer would hide upstream regressions. Reconsider if the patched harness still shows spurious pops.
- A nitro-router copy or fork of the native stack host. Excluded by the patch-and-upstream Key Decision.

#### Deferred to Follow-Up Work

- Upstream events for R20 (`onTransitionStart`/`onTransitionEnd`) and R22 (`onTabPress`/`onTabLongPress`). nitro-ui-navigation 0.3.0 emits none of them. See Open Questions.

### Dependencies / Assumptions

- Nitro UI's bundler loads Rolldown plugins from `app.json` `bundler.plugins`. Each module default-exports `(ctx: { root, platform, mode }, options) => RolldownPlugin`, and a change to the plugin list needs a dev-server restart.
- nitro-ui-navigation 0.3.0 provides the native stack, tab and split hosts on `@react-navigation/core` 7.24.0 and `@react-navigation/routers` 7.6.5. It does not export `createNavigationContainerRef`, `StackActions` or `usePreventRemove` (open PR #934).
- Upstream #932 (iOS reset or quick push-pop-push loses routes) blocks R35 and R39. Upstream #933 (native back ignores `usePreventRemove`) blocks R21. Related #955 (replacing every screen leaves the old one) is fixed by the same coalescing change as #932, and open PR #970 fixes the reset half of #932 and all of #955.
- nitro-ui-navigation 0.3.0 has no native transition, tab-press or tab-long-press events, which R20 and R22 need.
- `@tanstack/router-generator` hardcodes `@tanstack/<target>-router` as its import module (open RFC TanStack/router discussion #7957). The plugin rewrites it (KTD5).
- Nitro UI's JS runtime provides `URL`, `URLSearchParams`, `AbortController` and `queueMicrotask`, or nitro-router can polyfill them. U3 verifies this.
- The unscoped npm name `nitro-router` is available; unverified.

### Outstanding Questions

**Resolve Before Planning**

- None.

**Deferred to Implementation**

- Whether R20 and R22 get upstream nitro-ui-navigation events this alpha, patched and sent upstream like #932 and #933, or stay unsupported. Until decided, their options are typed and documented as not yet firing.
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
- Reference Start app entry files: the local one-office repository, `apps/web/src/router.tsx`, `start.ts` and the tail of `routeTree.gen.ts`.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Navigation history is a tree of outlets, and the router reads one location per outlet.** An outlet is one stack of entries: a stack navigator, one tab, or one slot. A tabs layout has one outlet per tab with one focused. A slot layout has one outlet per slot, all visible. `getLocation()` returns the focused primary outlet's top entry. Native stacks, tabs and slots are all the same structure, so slots (R60–R65) do not force a rewrite of the sync core. TanStack's linear `RouterHistory` cannot express per-tab stacks, and the official RN alpha's single stack confirms the limit.
- KTD2. **History runs ahead of native, and a reconciler drives native from committed state.** Router navigations write entries to the outlet tree. The reconciler pushes a native screen when its matches commit or `pendingMs` elapses (R24), using minimal actions (push, `pop(count)`, `jumpTo`, or a keyed reset) dispatched through the `NavigationContainer` ref.
  - Each entry has a stable native key, separate from `__TSR_key`, carried in a reserved route param. React Navigation's `PUSH` always generates its own route key, and only `reset` and `initialState` keep supplied keys. The reconciler therefore builds expected and actual native state from that param, never from React Navigation route keys.
  - A `replace` to the same leaf route, such as a search-only change, keeps the native key and updates the entry in place with no native dispatch. A replace that changes the route gets a new native key.

  A redirect that replaces a pending entry therefore never shows the pre-redirect screen. The alternative, deriving history from React Navigation state, would force a native push before data arrives.
- KTD3. **Native wins, measured against what the reconciler last dispatched.** Nitro UI reports a swipe-back, back button, sheet dismissal or tab tap only after it has happened, with no veto. In `onStateChange`, a change counts as native-initiated only when it differs from the reconciler's expected native state, not from history. Intermediate states from the reconciler's own dispatches are therefore never misread as user pops. A native change is written back to the outlet tree with origin `native`, triggers one `notify` and so one `router.load`, and cancels any pending router navigation in that outlet. Guards and redirects after a native pop can only correct forward. The exception is a screen prevented from removal under the #933 opt-in (KTD10).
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

  nitro-router declares Nitro UI and React as exact peers, so the minimum supported Nitro UI version is 0.3.0. It dispatches raw action objects and imports React Navigation types only, with one runtime exception: `NavigationIndependentTree` for slot containers (KTD8), which nitro-ui-navigation 0.3.0 does not re-export. For that import nitro-router declares `@react-navigation/core` as an exact 7.24.0 peer, so it resolves to the copy nitro-ui-navigation already uses. A second copy breaks hooks, so U1 checks that only one copy resolves.
- KTD10. **Gated features are built behind an explicit opt-in that defaults off.** Stack-reset redirects (R35), deep-link stack building (R39) and cancellable removal (R21) are implemented in nitro-router behind a router option named for the upstream fixes it needs. The docs say the opt-in requires those fixes, the patched example apps turn it on, and the default flips only once Nitro UI releases them.
  - With the opt-in off, a redirect replaces only the current entry, and the docs say back may reach the previous screen. To keep protected data from showing, the redirect also clears the committed match snapshots and cached loader data of every entry left in any outlet whose middleware chain differs from the redirect target's. That covers inactive tabs and slots. Those entries render their pending state until `router.load` re-runs middleware when they regain focus.
  - With the opt-in off, `onBeforeRemove` warns in development and does not block.

  This instantiates the patch-and-upstream Key Decision (governs R21, R35, R39). The opt-in mechanism itself is a planning choice.
- KTD11. **Local fixes live as `bun patch` files under root `patches/` and `patchedDependencies`.** Only the example apps install nitro-ui-navigation, so the patch reaches only them. nitro-router declares nitro-ui-navigation as a peer, so its consumers never receive the patch. Each patch carries its harness test in the example app. The #933 patch includes the nitrogen-regenerated spec files. This instantiates the patch-and-upstream Key Decision (governs R21, R35, R39, R43). (session-settled: user-directed — chosen over forking the native stack into nitro-router: forbids divergence from Nitro UI)
- KTD12. **A layout's `navigator` must be a string literal.** The generator records only option names, not values. The plugin reads `navigator` from the layout file's `createFileRoute` options with its own parse and emits the route → navigator type map (R15). A non-literal value fails generation with the file name.
- KTD13. **Middleware compiles to `beforeLoad` in nitro-router's own `createFileRoute`.** The runtime wrapper runs app-global middleware, then the route's middleware, then the user's `beforeLoad`, merging context (R30–R34). Because nitro-router owns `createFileRoute`'s generics, the merged context type is passed through as the route's `beforeLoad` context. No generator transform is needed.
- KTD14. **Cross-outlet navigation makes the target outlet end exactly at the target.** If the target is already in that tab's or slot's stack, the stack pops to it, otherwise the target is pushed with its parent entries beneath. Back then stays within the outlet, and the tab navigator's own `backBehavior` handles back at a tab root. Navigating to a non-modal target while a modal is up dismisses the modals first.
  - Tabs render their stack only after their first visit. When the target tab's stack has not mounted, the reconciler dispatches `jumpTo` and holds the remaining pushes for that outlet.
  - It dispatches the held pushes when `onStateChange` first reports that tab's nested stack, and it treats the stack's initial route as expected, not as a native change.
- KTD15. **Platform route trees are virtual modules keyed on `ctx.platform`; the on-disk tree serves types.** For each platform, the plugin's scan picks the platform file over the shared one and fills a missing platform with a `notFound()` stub (R57) or fails (R58). The generated tree includes a type-level check that variants agree (R55). The plugin's `resolveId` and `load` serve the platform's virtual tree for every import of the configured `generatedRouteTree` path. `router.tsx`'s `routeTree` import therefore gets that platform's tree, and the on-disk file is never bundled.
- KTD16. **Docs use Astro with Fumadocs, as in loom.** Resolves the brainstorm's deferred docs-stack question.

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
    EN --> AP["appInstance from src/app.ts"]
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
| The #932 patch does not remove every spurious pop, for example during a swipe overlapping a router push. | Mitigated: U2's harness covers the issue's cases, and U3's rapid-navigation scenarios run on the patched build. A remaining failure stops work at U3. |
| `@tanstack/router-generator`'s virtual route list cannot carry platform variants or slot folders with correct route ids. | Mitigated: U5 pins generator output with fixtures first. If the virtual list cannot express them, the plugin emits those trees itself and keeps the generator for the main tree only. Decided at U8 and U9 against the fixtures. |
| A child `RouterCore` per slot (KTD8) cannot be typed through one `Register`. | Mitigated: U3 proves the runtime side, and U8 starts with the slot type tests. If typing fails, slot routes are typed from the generated per-slot tree directly, without `Register`. |
| Nitro UI's JS runtime lacks `URL`, `URLSearchParams` or another global router-core needs. | Mitigated: U3 checks at startup, and nitro-router ships minimal polyfills for what is missing. |
| nitro-ui-navigation changes weekly, and open PRs #934, #970 and #1023 touch the same code as the patches. | Accepted: exact pins (KTD9). The patches are rebased when Nitro UI is bumped, which is a deliberate, separate change. |
| A generator upgrade changes the import module or file layout the rewrite depends on. | Mitigated: exact pin plus U5's fixture snapshots, which fail on any change. |

### Implementation Constraints

- Files are TypeScript under `apps/router/src/`, built with `vp pack` into `dist`, and tested with `vp test`, following loom's `apps/kello/vite.config.ts`.
- The package exports are `nitro-router`, `nitro-router/plugin` and `nitro-router/entry`.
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
    middleware/              createMiddleware, createApp
    linking/                 launch URL, incoming URLs, splash
    entry/                   nitro-router/entry root
    plugin/                  Rolldown plugin, scan, generator wrapper
  native/                    Nitro module for incoming URLs (Swift, Kotlin, nitrogen spec)
  test/types/                type tests
apps/docs/                   Astro + Fumadocs site
packages/examples/
  sync-lab/                  U3 prototype app
  notes/                     R43 example app
patches/                     nitro-ui-navigation patches
```

---

## Implementation Units

| U-ID | Title | Key files | Depends on |
|---|---|---|---|
| U1 | Workspace and toolchain bootstrap | `package.json`, `apps/router/*`, `packages/examples/sync-lab/` | — |
| U2 | #932 patch for nitro-ui-navigation | `patches/`, `packages/examples/sync-lab/__tests__/` | U1 |
| U3 | History-sync prototype (go/no-go gate) | `apps/router/src/history/`, `apps/router/src/native/` | U1, U2 |
| U4 | Router runtime and route API | `apps/router/src/router/` | U3 |
| U5 | Generator plugin | `apps/router/src/plugin/` | U4 |
| U6 | Entry, app config and app root | `apps/router/src/entry/`, `apps/router/src/middleware/createApp.ts` | U4, U5 |
| U7 | Native navigators and modals | `apps/router/src/native/` | U3, U6 |
| U8 | Parallel routes (slots) | `apps/router/src/slots/`, `apps/router/src/plugin/` | U7 |
| U9 | Platform route variants | `apps/router/src/plugin/` | U5 |
| U10 | Screen options | `apps/router/src/native/screenOptions.ts` | U7 |
| U11 | #933 patch for nitro-ui-navigation | `patches/`, example harness tests | U3 |
| U12 | Native events | `apps/router/src/native/events.ts` | U7, U11 |
| U13 | Middleware and redirects | `apps/router/src/middleware/` | U6, U7 |
| U14 | Data loading, pending and preload | `apps/router/src/router/`, `apps/router/src/native/` | U7, U13 |
| U15 | Deep links and launch | `apps/router/src/linking/`, `apps/router/native/` | U13 |
| U16 | Example app on iOS and Android | `packages/examples/notes/` | U8–U15 |
| U17 | Docs site | `apps/docs/` | U16 |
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
   - Update the expected state at dispatch time.
   - Classify `onStateChange` diffs against expected.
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

### U4. Router runtime and route API

**Goal:** Apps can create a typed router and file routes with nitro-router's API, with TanStack options keeping their meaning.

**Requirements:** R3, R4, R5, R23, R25, R48, R50 (the `Register` interface); KTD7

**Dependencies:** U3

**Files:**
- `apps/router/src/router/createRouter.ts`, `route.ts`, `fileRoute.ts`, `register.ts`, `hooks.ts`, `useSelector.ts`, `Link.tsx`, `augment.ts`
- `apps/router/src/router/*.test.ts(x)`
- `apps/router/test/types/route-api.test-d.ts`

**Approach:**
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
4. Append the `Register` footer, importing types from `routerEntry` (default `./router.tsx`) and `appEntry` (default `./app.ts`, omitted when absent).
5. Emit the route → navigator map from string literals (KTD12).
6. Resolve `@tanstack/router-core/isServer` to the client build (KTD6).

**Execution note:** Pin generator output with fixture snapshot tests before adding the rewrite, so generator upgrades show up as diffs.

**Patterns to follow:** `@tanstack/router-plugin` `src/core/router-generator-plugin.ts` (lifecycle); `@tanstack/start-plugin-core` `route-tree-footer.ts`.

**Test scenarios:**
- A fixture folder with `__root.tsx`, `_tabs.tsx` (`navigator: 'tabs'`) and `notes/$id.tsx` generates a tree with no `@tanstack/react-router` import anywhere.
- The generated footer declares `Register` with `router` and `config`, and omits `config` when `app.ts` is absent.
- Adding a file under the routes folder during watch regenerates the tree.
- Deleting a file during watch regenerates the tree.
- A route file that imports `createFileRoute` from `nitro-router` stays byte-identical after two generation runs, and no watch-triggered regeneration follows.
- A new empty file under the routes folder is scaffolded with a `nitro-router` import.
- `navigator: someVar` fails generation with the file name.
- Unknown option keys fail with the key name.
- Resolving `@tanstack/router-core/isServer` returns the client module.
- Type: the generated navigator map types `screen` options per parent navigator (AE2).

**Verification:** Plugin tests pass. With the plugin listed in sync-lab's `app.json`, adding a route file on the running dev server updates the tree and the editor types.

### U6. Entry, app config and app root

**Goal:** A Nitro UI app needs only `app.json`, `src/router.tsx`, an optional `src/app.ts`, route files and a one-line `src/index.tsx`.

**Requirements:** R48, R49, R50, R51, R52

**Dependencies:** U4, U5

**Files:**
- `apps/router/src/entry/index.tsx` (`nitro-router/entry`), `apps/router/src/entry/Root.tsx`
- `apps/router/src/middleware/createApp.ts`
- `apps/router/src/plugin/virtualEntry.ts` (virtual module that imports the configured `routerEntry` and `appEntry`)
- `apps/router/src/entry/*.test.tsx`, `apps/router/test/types/register.test-d.ts`

**Approach:**
1. The entry calls `registerApp` with nitro-router's root.
2. The root calls `getRouter()` once and applies `appInstance.getOptions()`.
3. It mounts the `NavigationContainer` and reconciler from U3.
4. Launch URL and splash hooks stay no-ops until U15.
5. `createApp` stores the options factory and exposes `getOptions`.

**Patterns to follow:** one-office `apps/web/src/router.tsx` and `start.ts`; Start's `createStart`.

**Test scenarios:**
- With only `router.tsx`, the root renders the index route.
- With `app.ts` present, its options are read once at startup.
- `getRouter` is called exactly once across re-renders.
- Type: `Register['config']` exposes `app.ts` options, and `Register['router']` types `Link` targets with no user `declare module`.
- Type: a missing `app.ts` leaves `config` unset without errors.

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

**Requirements:** R30, R31, R32, R33, R34, R35, R36, R49 (global middleware), F3, F4, AE6, AE7; KTD10, KTD13

**Dependencies:** U6, U7

**Files:**
- `apps/router/src/middleware/createMiddleware.ts`, `compose.ts`, `redirect.ts`
- `apps/router/src/router/fileRoute.ts` (wrap `beforeLoad`)
- `apps/router/src/middleware/*.test.ts`, `apps/router/test/types/middleware.test-d.ts`

**Approach:**
1. `createMiddleware` builder with `.middleware()` and `.handler()`.
2. Compose global, then parent-to-child route middleware, then `beforeLoad` (KTD13).
3. `redirect({ presentation: 'modal' })` presents over the current stack (R36).
4. Default redirects reset stacks and tabs when the KTD10 opt-in is on, and otherwise replace the current entry.
5. Pending UI starts only after middleware and `beforeLoad` resolve, so no protected screen renders before a redirect (F3).
6. With the KTD10 opt-in off, a redirect clears protected entries' snapshots and cached loader data in every outlet (KTD10).

**Test scenarios:**
- Global middleware runs before root route middleware, which runs before child middleware, on push and on back navigation.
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

### U15. Deep links and launch

**Goal:** The app opens at the launch URL and handles incoming URLs, building full stacks, with the splash held until the first navigation resolves.

**Requirements:** R37, R38, R39, R40, R49 (`linking`, `splash`), F3, AE8; KTD10

**Dependencies:** U13

**Files:**
- `apps/router/native/` (Nitro module: nitrogen spec for initial URL and URL events, Swift and Kotlin implementations)
- `apps/router/src/linking/linking.ts`, `buildStack.ts`, `splash.ts`
- `apps/router/src/linking/*.test.ts`

**Approach:**
1. Confirm on sync-lab how a Nitro module observes the launch URL and later URLs under Nitro UI's app and scene delegates. On iOS that means the scene delegate's URL and user-activity callbacks. On Android it means the host activity's intent and new-intent callbacks. Record the chosen hook in this unit.
2. The Nitro module exposes the initial URL and an incoming-URL event for custom schemes, universal links and app links.
3. List the app edits the module needs, for the R42 installation docs:
   - nitro-router in `app.json` `modules`.
   - iOS URL types and associated domains.
   - Android intent filters.
4. URLs are filtered by `linking.prefixes`, passed through `linking.rewrite` and TanStack rewrites, then matched.
5. Cold start hydrates the outlet tree, and so the `NavigationContainer` `initialState`, with the target's parent entries. Hydration happens only after the target navigation commits, including global and route middleware and `beforeLoad`, with no redirect or `notFound`. On a redirect, the stack starts at the redirect target and the parents are discarded.
6. Deep links while running build the stack: KTD14 for the outlet, and a keyed reset when the KTD10 opt-in is on.
7. The splash is held when `holdUntilFirstNavigation` is set, and released when the first navigation resolves.

**Test scenarios:**
- A URL outside `linking.prefixes` is ignored.
- A rewrite maps `myapp://n/42` to `/notes/42`.
- Covers AE8: while on Settings, an incoming `myapp://notes/42` activates Notes with `/notes` beneath `/notes/42`, and back returns to `/notes` (simulator, opt-in on).
- Covers F3: a logged-out cold start at `myapp://notes/42` shows login first, and no protected screen renders (simulator).
- With the opt-in off, a logged-out cold start at `myapp://notes/42` leaves `/login` as the only entry, and the `/notes` loader is never called.
- With `holdUntilFirstNavigation`, the splash stays until a slow blocking loader resolves.

**Verification:** Tests pass. AE8 and F3 pass on the iOS simulator. Custom-scheme launch is confirmed on Android in U16.

### U16. Example app on iOS and Android

**Goal:** A realistic example app demonstrates every R43 feature on both platforms, with router and native in agreement after every step of F1–F5.

**Requirements:** R43, success criteria; KTD10 (opt-in on), KTD11

**Dependencies:** U8, U9, U10, U12, U13, U14, U15

**Files:**
- `packages/examples/notes/` (Nitro UI app: `app.json` with plugin options, `src/router.tsx`, `src/app.ts`, `src/routes/**` with tabs, nested stacks, a modal, a `@player` slot, an `.ios`-only route, `_authed` middleware, deep-link config, loader-backed screens using TanStack Query)
- `packages/examples/notes/__tests__/flows.harness.tsx`

**Approach:** Build on sync-lab's lessons, not its code. sync-lab stays as the sync regression lab. Run the flow matrix on the iOS simulator and the Android emulator.

**Test scenarios:**
- F1–F5 each end with router location, outlet snapshot and native screens in agreement, on iOS.
- F1–F5 each end the same way on Android.
- Android system back at a nested stack pops one screen and syncs.
- The `.ios`-only route shows the not-found screen on Android (AE9).

**Verification:** The harness passes on both platforms. A screen recording of F1–F5 on each platform is captured for review.

### U17. Docs site

**Goal:** Developers can install and use nitro-router from the docs alone.

**Requirements:** R42; KTD16

**Dependencies:** U16

**Files:** `apps/docs/` (Astro + Fumadocs: `package.json`, `astro.config.mjs`, `src/content/docs/**`)

**Approach:** Mirror loom's `apps/docs` setup. Pages:
- Installation, `app.json` options and entry files.
- File conventions and platform variants, including `moduleSuffixes`.
- Navigators, slots, screen options and events.
- Middleware and `app.ts`, data loading and deep links.
- The gated-features opt-in and its upstream requirement.
- Migrating from Expo Router.
- An alpha notice on the landing page.

**Test expectation:** none, because this unit is content only. The docs build and typecheck in the pipeline.

**Verification:** `bun run build` builds the docs. Each code sample matches the example app's working code.

### U18. Upstream PRs to margelo/nitro-ui

**Goal:** The #932 and #933 fixes are proposed upstream so nitro-router can make R21, R35 and R39 the default once they are released.

**Requirements:** Key Decision on patch-and-upstream; KTD10, KTD11

**Dependencies:** U2, U11

**Files:** none in this repo. The diffs come from `patches/`, and the harness tests move to nitro-ui's `apps/example/__tests__/`.

**Approach:**
1. Send #932 first, as its own PR with the stack-sync harness test. The PR description names the overlap with open PR #970, which fixes the reset half of #932 and #955.
2. Send #933 as a second PR after #932, with the prevent-remove harness test and regenerated nitrogen files.
3. Ask the user before opening each PR, since it publishes outside this repo.

**Test expectation:** none in this repo. Each upstream PR carries its own harness test.

**Verification:** Each PR is opened with the user's approval and linked, and the patch in `patches/` matches the PR diff.

---

## Verification Contract

| Gate | Command or method | Applies to |
|---|---|---|
| Install | `bun install` applies `patchedDependencies` without errors | all units |
| Build | `bun run build` | all units |
| Types | `bun run typecheck`, including `apps/router/test/types/*.test-d.ts` | U4–U15 |
| Unit tests | `bun run test` (`vp test` per package) | U1, U3–U15 |
| Lint and format | `bun run lint`, `bun run format:check` | all units |
| Native harness | `bun run nitro-ui test --platform ios <name>` inside the example app | U2, U3, U7, U11, U16 |
| Simulator flows | Drive the example app on the iOS simulator with the device automation tools; screenshot each step | U3, U6–U8, U10, U12–U16 |
| Android | The same flows on the Android emulator | U11 (Android cases), U16 |
| Security review | Review of changed code by the reviewer role, covering the Nitro URL module, URL prefix filtering and rewrite input handling | U15, U16 |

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

### From 2026-12-04 review

- **Two queued router pushes can be misread as a user pop** — Planning Contract, KTD3 (native wins, measured against what the reconciler last dispatched) and U3 (history-sync prototype) (P1, whole-doc cross-model, confidence 75)

  An intermediate native state between two in-flight reconciler actions differs from the single final expected state. KTD3 would classify it as native-initiated, cancel the pending navigation and desync router and native. U3's own scenario expects the opposite.
  Change: the reconciler keeps the ordered list of native states it expects from in-flight actions, and consumes them as `onStateChange` acknowledges them. A state counts as native-initiated only when it matches none of them.

- **Global middleware would run once per matched route** — Planning Contract, KTD13 (middleware compiles to `beforeLoad`) and U13 (middleware and redirects) (P1, whole-doc cross-model, confidence 75)

  Router-core calls each matched route's `beforeLoad`. Wrapping every route's `beforeLoad` with global middleware therefore runs global middleware several times per navigation, which breaks the order and side-effect count that R32 (global then parent-to-child middleware) promises.
  Change: global middleware runs once, in the root route's `beforeLoad`. Each route's wrapper runs only that route's own middleware, then its `beforeLoad`.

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

- **The splash hold has no timeout or failure exit** — Product Contract R40 and R49 (splash held until the first navigation) and U15 (P2, design-lens, confidence 75)

  If the first loader hangs on a bad network, the app stays on the splash screen with no way out. Recommendation: add a maximum hold time with a stated default. After it elapses, the first route's pending screen shows, and a loader failure releases the splash to the error screen.
