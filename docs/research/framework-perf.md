# Framework performance: re-renders, tree shaking, startup

Research note, December 2026. Flyck on Nitro UI 0.4.0 (Hermes, rolldown 1.3.4), with sizes measured
again on 0.6.0 ([On Nitro UI 0.6.0](#on-nitro-ui-060)). Everything here was
measured on the host. No simulator or device was used, so startup time and frame times are not measured,
except in [i18n](#i18n), which ran Release builds on an iOS simulator and an Android emulator.
For native binary size, see `docs/research/app-size.md`.

## How the JS was measured

`scripts/bundle-composition.ts` builds an app's Release JS the way
`nitro-ui bundle --release --static-framework-output` does. It runs the same `splitStaticFramework`,
then compiles `main.js` with the release `hermesc` flags and attributes the bundle to packages and
modules.

```sh
cd packages/examples/hello-world
bun ../../../scripts/bundle-composition.ts .              # sizes, bytes per package, top modules
bun ../../../scripts/bundle-composition.ts . --source     # attribute flyck to its src files, not dist chunks
bun ../../../scripts/bundle-composition.ts . --source --why state/sync.ts   # importer chain to a module
bun ../../../scripts/bundle-composition.ts . --plugin some-plugin.mjs       # try a rolldown change
```

Run it from the app folder, because app.json plugins resolve from the current directory. Its `main.hbc`
matches the real build byte for byte (hello-world: 312,052 bytes from both). React and `nitro-ui-*`
form the static framework. That part is compiled to C, linked into the runtime library and listed
separately as `framework.js`. Rebuild the workspace packages (`turbo run build`) before measuring,
because release builds read their `dist`. Sizes below are KiB.

## Results

| App         | main.js before | main.js after | main.hbc before | main.hbc after |        Δ hbc |
| ----------- | -------------: | ------------: | --------------: | -------------: | -----------: |
| hello-world |          425.4 |     **415.7** |           304.7 |      **296.7** | −8.0 (−2.6%) |
| chat-bench  |         3885.9 |        3887.7 |          4475.2 |         4476.1 |         +0.9 |

hello-world no longer ships the offline mutation queue, because it has no TanStack Query (see below).
chat-bench uses Query, so it keeps the queue. It grows by 0.9 KiB from the re-render fixes (the memo
wrappers and the tab-inputs reader).

### On Nitro UI 0.6.0

Measured again after the move to Nitro UI 0.6.0 (`perf/nitro-ui-0.6`), with the drawer change below
added. Before is 0.6.0 without this work, then the re-render fixes and the offline queue change, then
the drawer change on top. KiB, `main.js` / `main.hbc`:

| App         | Platform | 0.6.0 before    | + re-renders, offline queue | + drawer (after)  | Δ hbc         |
| ----------- | -------- | --------------- | --------------------------- | ----------------- | ------------- |
| hello-world | Android  | 425.4 / 304.8   | 415.7 / 296.7               | **408.1 / 291.2** | −13.6 (−4.5%) |
| hello-world | iOS      | 426.0 / 303.5   | 416.3 / 295.5               | **408.7 / 290.0** | −13.5 (−4.4%) |
| chat-bench  | Android  | 3886.8 / 4475.8 | 3888.6 / 4476.7             | 3889.8 / 4477.3   | +1.5          |
| chat-bench  | iOS      | 3886.3 / 4472.8 | 3888.1 / 4473.7             | 3889.3 / 4474.3   | +1.5          |

hello-world has no drawer layout, so it drops the drawer (7.6 KiB of `main.js`, 5.5 KiB of `main.hbc`).
chat-bench has one (`_tabs/chats/_lists.tsx`) and keeps it. Its drawer now sits in its own `dist`
chunk (8.8 KiB) behind a module wrapper, which costs it 0.6 KiB of hbc on top of the re-render fixes.
The static framework (`framework.js`) moves by 0.2 KiB at most.

## What the bundles are made of

hello-world `main.js`, by package, before:

| Package                 |   KiB | Notes                                                                |
| ----------------------- | ----: | -------------------------------------------------------------------- |
| flyck                   | 221.3 | router, outlet history, navigators, theme, toast API, a11y, restore  |
| `@tanstack/router-core` | 124.1 | `load-client` 36, `router` 36, route tree 19                         |
| `@flyck/style`          |  37.8 | base package, pulled in by the route tree's `@flyck/style/register`  |
| `@flyck/ui`             |  20.8 | base package: toast host, Button, Alert, registered as core services |
| `@tanstack/history`     |  11.0 |                                                                      |
| `@tanstack/store`       |   9.9 |                                                                      |
| app + virtual modules   |   4.3 |                                                                      |

chat-bench `main.js` (3.9 MiB) is mostly the app itself. `src/generated/messages.ts` alone is
1,747 KiB. Most of the rest is i18n polyfills. This was before [i18n](#i18n) removed the first row:

| Module                                           |   KiB |
| ------------------------------------------------ | ----: |
| `@formatjs/intl-getcanonicallocales/polyfill.js` | 247.5 |
| `@formatjs/intl-getcanonicallocales/index.js`    | 239.2 |
| `@formatjs/intl-locale/polyfill.js`              |  84.1 |
| `@formatjs/intl-localematcher`                   |  65.4 |
| `@formatjs/intl-pluralrules/polyfill.js`         |  53.9 |
| `@formatjs/icu-messageformat-parser`             |  44.2 |
| `@formatjs/intl-relativetimeformat/polyfill.js`  |  40.1 |
| `@formatjs/intl-supportedvaluesof`               |  39.3 |

## Tree shaking: what was checked

| Check                                     | Result                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `__DEV__` / `process.env.NODE_ENV`        | Already right. The bundler defines both for production. Release `main.js` contains no `process.env` and no dev-only warnings. The 18 `console.error` calls left are runtime error reports.                                                                                                                                                                                                                                           |
| Missing `sideEffects`                     | No package declares it. Marking every flyck, ui, style and `@tanstack` module side-effect-free except register, polyfill and entry files changed nothing (304.7 → 305.0). Everything in the bundle is reachable.                                                                                                                                                                                                                     |
| Barrel files                              | Not a problem. Named imports from `flyck`, `flyck/kit` and `@flyck/ui` shake down to what is used. The size problem is reachability from the entry and createRouter, not re-exports.                                                                                                                                                                                                                                                 |
| Minification                              | Rolldown `minify: "dce-only"`: no change. Compress only: 304.7 → 303.4. Full minify: 304.7 → 299.2 (−1.8%) but mangles names in stack traces. Hermes `-O` already removes dead code, so it was not turned on.                                                                                                                                                                                                                        |
| Dev tools, telemetry, i18n in hello-world | None reach it. `minimal-app-check` keeps feature packages out, and the bundle confirms it.                                                                                                                                                                                                                                                                                                                                           |
| Duplicate dependencies                    | `@formatjs/intl-getcanonicallocales` comes in at 3.4.2 (from `@flyck/i18n`) and 4.0.0 (pinned by `intl-locale`). Aligning both on 4.0.0 does not shrink the bundle: the two copies are two files, `polyfill.js` and `index.js`, and each bundles its own copy of the locale alias table. The version bump was reverted. `@formatjs/fast-memoize` 3.1.7 and 3.1.8 (5 KiB) are pinned by `intl-messageformat`, so that was left alone. |

### Fix: the offline mutation queue ships only with TanStack Query

`createRouter` imported `connectOfflineMutations` (`state/sync.ts`, 11.7 KiB of source) on its
own, so every app shipped the persisted mutation queue, even with no `@tanstack/query-core` to use it.
The router now calls `connectQueryOfflineMutations` (`state/network.ts`), and flyck/entry installs the
queue the way it already installs Query's `focusManager` and `onlineManager`:

```ts
setQueryOfflineMutations(hasQuery ? connectOfflineMutations : undefined);
```

`hasQuery` comes from `virtual:flyck/query` as a literal, so rolldown removes the branch and the
module. In hello-world, the string `flyck.offline-mutations` is gone from `main.js`. In chat-bench it
is still there. A router created outside flyck/entry, as in unit tests, connects no queue unless
`setQueryOfflineMutations` is called. `connectOfflineMutations` is still exported from `flyck/kit` and
`flyck/state` for direct use.

### Fix: the drawer navigator ships only with a drawer layout

`createRenderNavigator` imported `DrawerNavigator` (`native/drawer.tsx`), so every app shipped the
drawer. Whether a route uses `navigator: "drawer"` is a string literal in the route file, and the plugin
already reads it to generate the navigator map. The plugin now serves that as a literal from
`virtual:flyck/navigators`, and flyck/entry installs the drawer the way it installs the offline queue:

```ts
setDrawerNavigator(hasDrawer ? DrawerNavigator : undefined);
```

Two more things were needed for rolldown to drop the module. `registerView("FlyckDrawer", …)` and the
drawer's `createContext` run at module load, and `flyck`'s index re-exports `useDrawer` and
`openDrawer`, so both calls are marked `/* @__PURE__ */`. The view's setters are built in a function for
the same reason; an object spread at the top level counts as a side effect.

The dev server always ships the drawer: a drawer layout added while it runs would not reload the
virtual module. `flyck/kit/testing`, which `@flyck/testing` renders apps with, installs it too, so app
tests render drawer layouts as before. A router rendered without either that uses a drawer layout fails
with an error that names the layout. `src/entry/treeShaking.test.ts` bundles flyck/entry from source
with both flags and checks the drawer and the offline queue are dropped or kept.

## Re-renders

The framework's own packages are built with `"use no memo"`, so the React Compiler does not memoize
them. The render-count tests run on the inert host that uses Nitro UI's React reconciler
(`test/inertRenderer.ts`). Native navigators are replaced with counting stand-ins. Before: counts
with the original code. After: counts with the fixes.

| Event                                  | Component                                    | Before | After | Test                                         |
| -------------------------------------- | -------------------------------------------- | -----: | ----: | -------------------------------------------- |
| Navigation `/` → `/b` under a layout   | `__root` component                           |      1 |     0 | `router/renderCount.test.tsx`                |
|                                        | layout route component                       |      1 |     0 |                                              |
| Network Wi-Fi → cellular, still online | root, layout, leaf route components          | 1 each |     0 |                                              |
| `router.invalidate()`                  | root and layout components                   | 1 each |     0 | (the leaf reading loader data still renders) |
| Tab switch (router)                    | root `NavigationContainer` (SyncedContainer) |      1 |     0 | `native/navigatorRenders.test.tsx`           |
| Push inside a tab                      | root `NavigationContainer`                   |      1 |     0 |                                              |
| Native tab selection                   | root `NavigationContainer`                   |      1 |     0 |                                              |
|                                        | tab navigator (options of every tab re-run)  |      2 |     1 |                                              |
| A toast shown at another position      | cards already on screen                      | 1 each |     0 | `ui/src/toast/ToastHost.test.tsx`            |

Each count is renders per event inside one `act`. On a device the router's steps land in separate
ticks, so the "before" side renders more often than these numbers show.

The fixes:

1. **Route components render only from their own state and contexts** (`router/Matches.tsx`).
   `renderMatch` created a new `<Component />` element on every `Matches` render, so a change in the
   live matches rendered every route component on the chain, `__root` included. The component now
   renders through a memoized `RouteComponent`, as TanStack Router memoizes its own component element.
   Hooks such as `useLoaderData` and `useParams` read the match scope context, so they still update.
2. **`Matches` reads only `isConnected`**. It read the whole network state through `useNetwork()`, so a
   change of connection type or of `isExpensive` rendered every mounted screen.
3. **`RootNavigator` is memoized** (`native/navigators.tsx`). It has no props, and `__root`'s
   `<Outlet />` rendered it again on every navigation. That also re-ran `SyncedContainer`, with its
   `JSON.stringify(layout)`, and `NavigationContainer` with new callbacks.
4. **The tab navigator subscribes to what its options read** (`createTabInputsReader`). It subscribed
   to the whole outlet snapshot, so a focus change alone re-ran every tab's `screen` and badge function
   and handed `Tabs.Navigator` new options. It now renders when an entry's committed matches change or
   a stack grows or shrinks. An invalidate commits new matches, so badges still update then, as
   `docs/routing/navigators` promises.
5. **Drawer inset reports keep state when unchanged** (`native/drawer.tsx`). Each report set a new
   `{ left, right }` object, which made a new `useDrawer()` value and rendered every reader.
6. **`ToastCard` is memoized** (`@flyck/ui`). Each position's stack re-renders for every toast in the
   queue and on every keyboard or safe-area change, and its cards rendered with it. An entry never
   changes once it is queued.

Checked and left as they are:

- Theme: `useOptionalTheme` returns the same object until the palette changes, and `useTheme` caches
  its result per theme. No change needed.
- `EntryScreen`, `OutletStack`, `KeyboardScreen`, the screen prevention context: their values are
  already memoized or held in state, and `OutletStack` is already `memo` with per-outlet selectors.
- `Root` builds `overlayProps` on each render, but it renders only two or three times per launch.
- `ToastStack` still subscribes to the keyboard inset at every position. Its cards no longer follow it,
  so what remains is one small view per stack.

## Startup

Module load and the work before the first frame were read for deferrable work. Nothing heavy was
found:

- flyck/entry's top-level work is the native bridges (linking, app state, navigation state store,
  network) and extension `bootstrap`. The first frame needs all of them.
- The capability probes in `OutletStack` and `navigators` are a few property reads at module load.
- `polyfills.ts` defines only what Hermes lacks.
- `connectOfflineMutations` returned at once without a `queryClient`. It no longer loads at all in apps
  without Query (see above).

Measuring cold start needs a device. `startupMark` (`bundleLoad`, `splash`, `firstDraw`) is already
in place for it.

## i18n

`@flyck/i18n` loaded four formatjs polyfills (canonical locales, `Intl.Locale`, plural rules,
relative time). Each installs only when the runtime fails its `shouldPolyfill()` check, but all of
them always ship. This section checks which APIs Hermes has, then removes what never needed to ship.

### What Hermes has (Nitro UI 0.6.0, `nitro-hermes`, Release builds)

A temporary probe screen in hello-world (no i18n, so `Intl` is untouched) ran each feature check
and each formatjs `should-polyfill` entry on iOS simulator `flyck-device-tests` (iOS 27.2) and
Android emulator `flyck-device-tests` (Android 17). `Intl` has only `Collator`, `DateTimeFormat`,
`NumberFormat` and `getCanonicalLocales` on both.

| API                                       | iOS                                                                                                                                          | Android                                                                                                                                           |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Intl.getCanonicalLocales`                | Present, but fixes case only: `iw` stays `iw`, `en-u-kn-yes` stays. formatjs `shouldPolyfill()`: true                                        | Present and canonicalizes (`iw` → `he`, `en-u-kn-yes` → `en-u-kn`). `en-u-aa-yes` → `en-u-aa` fails formatjs's check, so `shouldPolyfill()`: true |
| `Intl.Locale`                             | Missing                                                                                                                                      | Missing                                                                                                                                           |
| `Intl.PluralRules` (cardinal and ordinal) | Missing, for every locale (en, es, fr, pt-PT, ar, ru, pl, cy)                                                                                | Missing, same                                                                                                                                     |
| `Intl.RelativeTimeFormat`                 | Missing                                                                                                                                      | Missing                                                                                                                                           |
| `Intl.supportedValuesOf`                  | Missing                                                                                                                                      | Missing                                                                                                                                           |
| `Intl.NumberFormat`                       | Decimal, currency, percent, unit. No `formatToParts`, no `notation: "compact"` (prints `12,345`), no `signDisplay` (prints `3` for `always`) | Decimal, currency, percent, unit, compact (`12K`), `signDisplay`, `formatToParts`                                                                 |
| `Intl.DateTimeFormat`                     | `dateStyle`, `timeStyle`, fields, `timeZone`, `formatToParts`. No `formatRange`                                                              | Same, no `formatRange`                                                                                                                            |
| `ListFormat`, `DisplayNames`, `Segmenter` | Missing                                                                                                                                      | Missing                                                                                                                                           |

So both platforms need the same polyfills, and there is nothing to split per platform. The
`NumberFormat` gaps on iOS are outside what `@flyck/i18n` polyfills, and this change leaves them alone.

The polyfills also need each other at runtime. Plural rules and relative time resolve locales with
`@formatjs/intl-localematcher`, whose best-fit matcher calls `Intl.Locale#maximize` for any locale
without data of its own: with `Intl.Locale` removed, `new Intl.PluralRules("es-MX")` throws
"Intl.Locale provider is unavailable", where `es` works. `intl-locale` imports
`intl-supportedvaluesof` for its `getCalendars()` and similar. So `localematcher`,
`supportedvaluesof` and `intl-locale` all stay.

### Change: the locale alias table ships once

`@formatjs/intl-getcanonicallocales/polyfill.js` is a self-contained bundle with its own copy of
the alias and likely-subtags tables. `intl-locale` imports the package's `index.js`, which has
another copy. `@flyck/i18n` no longer imports `polyfill.js`. A small virtual module
(`virtual:flyck/i18n/canonical-locales`, evaluated before the other polyfills) imports the
package's `should-polyfill.js` and `getCanonicalLocales` from `index.js`, resolved from
`intl-locale`'s own dependency so both use the same file, and installs `Intl.getCanonicalLocales`
only when the check fails. It uses only the package's public exports, not the `Symbol.for` provider
registration. `@flyck/i18n` drops its direct dependency on `@formatjs/intl-getcanonicallocales`
3.4.2.

Locale data was already loaded per locale, and that was checked again. The source locale's plural and
relative-time data is evaluated with the polyfills. Each other locale's data sits in that locale's
catalog chunk (an `__esmMin` factory that only the catalog loader requires). Its bytes are in
`main.js`, but it is not evaluated at startup.

### Size (chat-bench, `scripts/bundle-composition.ts`)

|                     | iOS before | iOS after | Android before | Android after |
| ------------------- | ---------: | --------: | -------------: | ------------: |
| `main.js`           |     3898.1 |    3651.5 |         3898.6 |        3652.0 |
| `main.hbc`          |     4479.1 |    4462.7 |         4482.1 |        4465.6 |
| formatjs in main.js |      867.3 |     620.5 |          867.3 |         620.5 |

`main.js` shrinks by 246.6 KiB (6.3%). `main.hbc` shrinks by only 16.4 KiB, because Hermes stores each
string once per bytecode file, and the two copies of the table were mostly the same strings.

### Startup (chat-bench Release, 7 cold launches per platform, medians in ms)

The measurement was temporary instrumentation, which is not committed. A rolldown `renderChunk`
stamped `Date.now()` as the first statement of the app bundle, and `startupMark` posted the
`bundleLoad`, `splash` and `firstDraw` times to a host collector. Each run relaunched the app
through the device tools. The times below are measured from the bundle stamp. `bundleLoad` is the
evaluation of every module before flyck's entry runs.

|              | iOS before | iOS after | Android before | Android after |
| ------------ | ---------: | --------: | -------------: | ------------: |
| `bundleLoad` |         80 |        73 |            105 |            71 |
| `splash`     |        165 |       161 |            161 |           211 |
| `firstDraw`  |       1591 |      1573 |           2214 |          2468 |

On iOS, module evaluation drops by about 7 ms, and every run fell inside a tight range: 79–82 ms
before, 72–75 ms after. The Android emulator's spread is wider than the effect (`bundleLoad` 45–156 ms
before, 48–146 ms after), so it shows no measurable change either way. `firstDraw` waits for the
splash to hide, and that wait dominates it.

### Behaviour

The i18n unit tests pass, including the ICU oracle tests. `intlPolyfills.test.ts` now removes what
Hermes lacks, including a `getCanonicalLocales` that does not canonicalize. It checks that plural
rules, relative time, `Intl.Locale#maximize` and the canonical locales install from the generated
modules, that the canonical-locales module keeps a runtime that passes its check, and that the
alias table is imported only through `index.js`. The chat-bench `__tests__/lab/intl.harness.tsx`
(plurals, relative time and dates in en and es, and ICU through the translator) passes on both
devices.

## What's left, and why

- **chat-bench's remaining i18n polyfills, about 620 KiB of `main.js` (see [i18n](#i18n)).** Hermes
  lacks every API they provide, on both platforms. The largest part is the `intl-getcanonicallocales`
  table (239 KiB), which `Intl.Locale#maximize` needs for locale matching. Shrinking it further would
  mean a lookup-only locale matcher, or Hermes shipping `Intl.Locale`.
- **`@flyck/style` (38 KiB) and `@flyck/ui` (21 KiB) in hello-world.** Both are base packages by design.
  `@flyck/style` belongs to another agent, so it was not touched.
- **Minifying the release bundle** saves 1.8% of hbc. Mangled names cost stack trace readability,
  so it was not turned on. It would be a Nitro UI bundler option.
- **`scripts/minimal-app-check.ts`** packs the workspace and runs native `--build-only` builds for
  iOS and Android. It was not run here, to keep the machine free for the agents benchmarking on it.
  The change keeps feature packages out of the minimal app, and `check-import-graph` passes.
