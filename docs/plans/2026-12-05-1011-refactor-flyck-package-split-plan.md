---
title: Flyck Package Split - Plan
type: refactor
date: 2026-12-05
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Flyck Package Split - Plan

## Goal Capsule

- **Objective:** A Flyck app installs only what it uses. A new app with just `flyck` gets routing, navigators, UI and styling and nothing else: no auth, database, telemetry, i18n or other feature code, types, dependencies or native binaries. Each feature is added with one command (telemetry's native crash reporting also needs one line added by hand, per R15) and behaves exactly as it does in the nitro-router alpha today.
- **Means:** Rename `nitro-router` to `flyck` (CLI plus core, like `expo`), then move each feature into its own `@flyck/*` package that plugs into the core through public contribution points, the way TanStack Start extends TanStack Router (KTD2, KTD3).
- **Authority:** User decisions in this plan's Key Decisions > R-IDs > KTDs > unit Approach text. The existing alpha plan (`docs/plans/2026-12-03-2317-feat-nitro-router-plan.md`) stays authoritative for feature behaviour; this plan changes packaging and wiring only.
- **Execution profile:** Deep. One branch, `refactor/flyck-split`, cut from `feat/nitro-router-alpha` after wave F of the alpha plan merges. It runs in the waves listed under Sequencing, with the full gate green before each next wave. It is local-only until U19, which needs the user's go-ahead.
- **Stop conditions:**
  - Stop if wave F hasn't merged. This work must not run alongside feature waves.
  - Stop and report if a unit can only keep its tests green by changing behaviour an app can observe, other than import paths and package names.
  - Stop if native subscriber registration (KTD8) can't keep telemetry's native start ahead of bundle load.
  - Stop if a unit can only work by forking a Nitro UI package, or by applying a patch to a user's app through the CLI (R21).
  - U19 never runs without the user's explicit go-ahead in the conversation.
  - U21 never opens a PR on a `margelo` repository without the user's explicit go-ahead in the conversation.
- **Who finishes:** the alpha plan's executing thread runs U1–U18, U20 and U22 with its usual wave, worktree and review discipline. The user approves U19, rewriting commit history and the first push and publish, and each U21 upstream PR.

---

## Product Contract

### Summary

Split the single `nitro-router` package into `flyck`, the core framework and CLI, which ships with `@flyck/ui` and `@flyck/style`, plus separately installable `@flyck/*` feature packages. The core exposes contribution points for route and `__root` options, middleware gates, router lifecycle hooks, overlays, generated types, native app-lifecycle hooks and CLI steps. Each feature package registers through those points instead of being imported by the core. The plan also renames every `nitro-router` surface to Flyck, narrows the `@flyck/db` API, and prepares lockstep publishing from `ImRLopezAG/flyck`.

Flyck is a wrapper over stock Nitro UI (KTD20). Flyck owns routing and the route tree, typed options, build plugins, the CLI, feature packages and docs. Nitro UI owns everything native: views, navigators, runtime and bundler. Published packages work on stock Nitro UI from npm. Where Nitro UI lacks something we need, we send it upstream and gate the Flyck feature until it ships (U20, U21).

### Problem Frame

`nitro-router` is one package with 39 subpath exports. Its `package.json` carries every feature's dependencies: Sentry, Drizzle, TanStack DB, FormatJS, gettext, Oslo crypto, TanStack Form, TanStack Devtools and more. Its one native module ships every feature's Swift and Kotlin code, including billing, AppSearch, biometrics, WorkManager and FCM. An app that only wants routing still installs, type-checks and links all of it.

The coupling runs deeper than the package boundary. Core and features form one runtime import cycle across 26 source directories. `router/createRouter.ts`, `router/route.ts`, `middleware/compose.ts`, `router/augment.ts`, `entry/index.tsx` and `native/OutletStack.tsx` import auth, flags, purchases, notifications, spotlight, permissions, db, i18n and toast directly. The generated route-tree footer, the plugin option parser, the `setup`/`doctor` CLI and the native delegate classes are closed lists of features. Until those become open contribution points, no feature can leave the core. Nitro UI is still 0.3.0 with no new release, and its main branch has 70 unreleased commits and 223 open PRs, many overlapping our work. Nitro V1 merged to `margelo/nitro` main on 2026-12-05, but we already run its nightly (alpha.137), so it changes nothing for us. This is the moment to do it: nothing is published yet, the name has to change anyway because `nitro-router` is taken on npm, and the alpha's feature set is about to settle.

### Requirements

**Packaging**

- R1. `flyck` is one npm package that holds the core framework and the `flyck` CLI binary.
- R2. Features ship as separate packages under `@flyck/`: `ui`, `style`, `i18n`, `notifications`, `activity`, `tasks`, `db`, `auth`, `permissions`, `purchases`, `flags`, `telemetry`, `env`, `forms`, `share`, `spotlight`, `splash` (the optional intro video; the static launch splash stays in `flyck`), `devtools` and `testing`.
- R3. Installing a published `flyck` also installs `@flyck/ui` and `@flyck/style`, and both work without extra setup.
- R4. An app that does not install a feature package gets none of that feature's JS, types, npm dependencies or native code.
- R5. A feature is added with `flyck add <name>`. It installs the package as a direct dependency of the app and adds the package's app.json plugin entry. `@flyck/telemetry` is the exception covered by R15.

**Extension model**

- R6. `flyck` never statically imports an `@flyck/*` feature package. `@flyck/ui` and `@flyck/style` are registered the same way as features.
- R7. A feature package can add, through public `flyck` contribution points:
  - route and `__root` options, with types
  - middleware gates at a declared position
  - router lifecycle hooks
  - root overlays
  - `Register` keys in the generated route tree
  - generated-tree imports
  - URL schemes, associated domains and never-route callback URLs for linking
  - its own app.json options
  - native app-lifecycle hooks
  - CLI commands, `setup` steps and `doctor` checks
- R8. Two installed packages that claim the same route option, `__root` option or `Register` key fail the build, with an error naming both packages and the key.
- R8a. A route or `__root` that uses an option owned by an installed package whose extension is not registered fails at route construction, naming the option and the `flyck add` command. A protecting option such as `biometric` or `permissions` never loads a screen unprotected.
- R9. Apps never write `declare module` for Flyck or any `@flyck/*` package. Types for enabled features appear through the generated route tree.

**Behaviour preservation**

- R10. An app that enables the same features behaves exactly as it does on nitro-router today. Every existing unit test, type test and device harness passes after the move, with only import paths and package names changed, plus explicit `@flyck/<name>/register` imports in tests that build routers by hand. The one intended API change is R18.
- R11. These keep working unchanged:
  - the order middleware runs in: flags gate, route middleware, biometric gate, permissions, then `beforeLoad`
  - the order `setup` steps run in: notifications after activity, permissions after notifications, biometrics after locales
- R12. Configurable paths (`srcDirectory`, `*Entry`, `*Directory`, `routeFileIgnorePattern`) and tsconfig path aliases behave the same in every package that resolves paths.

**Native**

- R13. Apps subclass exactly one app delegate, one scene delegate and one Android activity, all from `flyck`. Feature packages hook app lifecycle events without asking the app to change those classes.
- R14. Native crash reporting from `@flyck/telemetry` still starts before the JS bundle loads.

**CLI and consent**

- R15. `flyck add telemetry` installs the package but never adds the native crash-reporting app.json entry by itself. It prints the entry for the developer to add, because that entry starts collection before any consent UI can run.
- R16. `flyck` CLI commands, `setup` steps and `doctor` checks come from the installed `@flyck/*` packages. `flyck doctor` reports any `@flyck/*` package whose version differs from `flyck`, and any duplicate copy of `flyck` in the app.

**Rename**

- R17. No `nitro-router` surface remains: package names, the CLI binary, import specifiers, virtual module ids, cache directories, plugin names, native module, class and resource names, setup markers, docs and examples. Historical plan files (`docs/plans/**`), `docs/solutions/**` and changelogs are exempt.

**Database**

- R18. `@flyck/db` exposes its own small `Database` API: open, query, exec, run, transaction, push, pull and sync status, plus the existing Drizzle and TanStack DB helpers. It no longer exposes the Turso JS client's types.

**Upstream**

- R21. Flyck is a wrapper over stock Nitro UI. Published `flyck` and `@flyck/*` packages work on stock Nitro UI from npm. There is no fork of any nitro-ui package, no patch applied to a user's app through the CLI, and no published package depends on `patches/`.
- R22. A Flyck feature that needs Nitro UI support the installed version lacks is capability-gated. At startup Flyck detects the support. If it is missing, Flyck logs a dev warning naming the needed Nitro UI version and the upstream PR, and does nothing. The API stays the same.
- R23. `docs/upstream-watch.md` maps open nitro-ui PRs to Flyck units. It is rechecked at each wave start and on every Nitro UI release, and overlapping work is gated on it.
- R24. An `icon` option in the `flyck` plugin entry of `app.json` makes `flyck setup` generate the app's iOS and Android icons, as it does the splash: an iOS `AppIcon` set with dark and tinted appearances, an Android adaptive icon with a monochrome layer, and an Android notification small icon. Setup writes only into the app's own `ios/` and `android/` folders, validates the images without an image library, is idempotent, and removes the files it generated when an option is removed. `doctor` warns when an app has no icon. (User-approved 2026-12-06.)

**Publishing**

- R19. All `flyck` and `@flyck/*` packages release on one shared version number, starting with an `alpha` prerelease tag.
- R20. The public repository is `ImRLopezAG/flyck`. Before the first push, every commit is authored as `angelg00lopez@gmail.com`.

### Key Decisions

- **Brand Flyck; `flyck` is the core and CLI; features live under `@flyck/*`.** Governs R1, R2, R17. (session-settled: user-directed — chosen over keeping `nitro-router`, which is taken on npm, and over Zefi, Flick and `@flyck/router` as the core package: Flyck reads fast and light, and the bare package mirrors `expo`)
- **`@flyck/ui` and `@flyck/style` ship with `flyck`.** Governs R3. (session-settled: user-directed — chosen over making them optional: every app needs native UI and styling)
- **Features extend the core the way TanStack Start extends TanStack Router.** Governs R6–R9. (session-settled: user-directed — chosen over the core knowing every feature: removable packages must not touch the core)
- **Narrow the `db` API inside the split; the Rust Turso rewrite comes after.** Governs R18. (session-settled: user-directed — chosen over a full rewrite keeping today's API and over keeping the C++: the split gives `@flyck/db` a new public surface anyway)
- **Flyck is a wrapper over stock Nitro UI.** Governs R21, KTD20. (session-settled: user-directed 2026-12-06 — chosen over forking any nitro-ui package and over applying patches through the CLI in user apps, which is a fork by another name. `patches/` stays only for the demo app and for testing upstream PRs)
- **Nitro UI patches go upstream, and gaps are capability-gated, never shipped.** Governs R22, KTD21, KTD22. (session-settled: user-directed 2026-12-06 — chosen over carrying patches in published packages)
- **Upstream PRs are drafted for the user's review and opened only on their go-ahead, from the ImRLopezAG account.** Governs KTD23. (session-settled: user-directed 2026-12-06)
- **The Android layer is Views plus Material Components.** Governs KTD24. (session-settled: user-directed 2026-12-06 — Nitro UI depends on `com.google.android.material:material:1.14.0` and has no Compose today. A separate Compose exploration may follow; this plan doesn't plan it)
- **The repo lives on the ImRLopezAG account, and commits use angelg00lopez@gmail.com.** Governs R20. (session-settled: user-directed — chosen over the ImRLopezAI account and the work email, both present on this machine)

### Scope Boundaries

- No new features, and no behaviour changes beyond names and import paths, except the R18 `@flyck/db` API narrowing (U14). `create-flyck` (U17) is the one new surface, included at the user's confirmation of the scoping call-out.
- `@flyck/device` is not created. The alpha plan lists device helpers (haptics, clipboard, review, image picker), but no `src/device` code exists yet. The package is created with that feature.
- The Rust rewrite of the Turso driver is out of scope. The compile spike on `chore/rust-turso-compile-spike` (`b2de8a7`) stays as the reference for it.
- **Considered and not built:**
  - **Namespacing every route option per package** (e.g. `auth:biometric`). Option names stay as the alpha shipped them. Collisions are caught at build time by R8 and in CI by U18's cross-package type test. It would be reconsidered if a third-party package ecosystem appears.
  - **Gating native linking on the app.json entry.** Installed packages are linked, as in Expo and Nitro UI (KTD10). Removing the package removes the code, which satisfies R4. It would be reconsidered if installed-but-disabled native code shows a measurable cost.
  - **A `nitro-router` compatibility package** that re-exports `@flyck/*`. Nothing was ever published under that name.

#### Deferred to Follow-Up Work

- The Rust Turso driver inside `@flyck/db`, behind the R18 API.
- A Compose exploration of the Android layer. The decision for this plan is Views plus Material Components (KTD24).
- `@flyck/device`, once its features exist.
- Third-party extension authoring docs and a stability promise for the contribution API beyond the alpha.
- The docs site at flyck.dev, which the user will set up after the first publish.

### Open Questions

- **Resolved (2026-12-06, user-directed): Nitro UI patches for published packages.** The workspace patches `nitro-ui-navigation`, `-bundler`, `-cli`, `-harness`, `-renderer`, `-runtime`, `-dev` and `nitro-core` at the root (`package.json` `patchedDependencies`). Published packages can't carry root patches. The answer is to upstream each patch area or capability-gate the feature, never to fork or ship patches (R21, R22, KTD21). Per-area fate is in the patch disposition table. U19 no longer waits on this.
- **Blocking U19 only: npm trusted publishing.** It is configured per package on npmjs.com, about 20 packages, and only after each name exists (U19 step 5). The user does this by hand.
- **Deferred to U19: history rewrite.** The rewrite to angelg00lopez@gmail.com runs once all alpha and split work is merged, right before the first push (R20).

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Layout: `packages/flyck` plus one `packages/<name>` per feature.**
  - `apps/router` moves to `packages/flyck`, `packages/style` stays as `@flyck/style`, `packages/turso` folds into `packages/db`, and `packages/splash` becomes `@flyck/splash`, a feature package the app installs to get the intro video. `flyck` keeps loading it by name and falls back to the static splash when it is absent, as today.
  - Directory names are unscoped (`packages/auth`).
  - `apps/docs` and `packages/examples/*` stay where they are.
  - This keeps one convention for every published package, so turbo filters and changesets globs stay simple.
- KTD2. **Rename first, split second.** U1 renames everything while the code is still one package, and U1's gate must be fully green before any extraction starts. Doing both at once would mix a 633-site mechanical rename into every extraction diff, making reviews and bisecting much harder.
- KTD3. **One extension registry in `flyck`, filled by side-effect imports that each feature's bundler plugin injects.**
  - The pattern already exists in `plugin/db.ts`: the plugin serves a virtual module and prepends `import "virtual:..."` to the app's router entry.
  - Each package exports its registration as a public `@flyck/<name>/register` entry that calls `defineExtension({ name, ... })`. The injected virtual module imports that entry, and so does the generated route tree's footer (KTD4), so a test that imports the app's route tree registers the same extensions the app does. Tests that build routers by hand import `/register` explicitly.
  - The core reads ordered contribution lists and never imports the feature.
  - The build registry (KTD5) records which option keys each installed package owns. When a route uses an owned key whose extension isn't registered, route construction throws (R8a). This generalises today's `permissions` "never imported" error in `middleware/compose.ts`.
  - Existing registries become contributions instead of being replaced: `permissions/runtime.ts`, `db/startup.ts`, `flags/registry.ts`, `tasks/registry.ts`, `router/instrumentation.ts`, `setToastPresenter`, `registerAuthCallbacks`, `registerI18n` and `registerTheme`.
  - Duplicate keys throw at registration, which satisfies R8 at runtime. U3 adds the build-time check.
- KTD4. **Types: each package augments `@tanstack/router-core` in its own `declare module`, and the generated route tree imports the type entry of each enabled package.**
  - TanStack Start does this for `server` on `FilebaseRouteOptionsInterface` in `start-client-core`.
  - The 15-parameter generic header of `FilebaseRouteOptionsInterface` has to be repeated exactly in each augmentation, because TypeScript only merges interfaces with identical type parameters. Header drift fails that package's own typecheck and U18's cross-package type test.
  - The generated tree imports each enabled package's type entry and `/register` entry (KTD3). An uninstalled or disabled feature contributes no types (R4, R9).
- KTD5. **`Register` keys come from footer contributions.** The footer (`plugin/footer.ts`) stops hard-coding `auth`, `theme`, `flags`, `locales` and `toastRoot`. Each package's bundler plugin contributes its footer lines, `Register` keys, owned option keys and linking contributions to a build-time registry in `flyck/plugin`.
  - The registry is keyed by the bundler context each plugin factory receives (root, platform, mode). Nitro UI's dev server runs one Rolldown engine per platform in one process and calls every factory again per engine, so the core route-tree plugin reads only its own build's entries.
  - A repeat contribution from the same package to the same build replaces the earlier one. Only two different packages claiming one key is an R8 collision.
  - U6 adds a `doctor` check for a duplicated `flyck` copy, which would split the registry module.
- KTD6. **Middleware gates and overlays declare their position explicitly.** Gate phases are `pre` (flags), `route` (the route's own middleware), `post` (biometric) and `final` (permissions), and run before the route's `beforeLoad`, so `compose.ts`'s fixed order (R11) becomes data. Overlays declare a numeric `layer` (the auth lock above the splash, devtools below it). Order never depends on registration order, because injected imports prepend in reverse app.json plugin order.
- KTD7. **In source and in the workspace build graph, `@flyck/ui` and `@flyck/style` depend on `flyck`, never the reverse. The primitives the core needs move into `flyck`.**
  - Moving into `flyck`: `activity/target.ts` (`RouteTarget`, `hrefOf`), `ui/focusChain`, `ui/action`, the keyboard helpers `native/KeyboardScreen` uses, and the toast presenter contract.
  - `@flyck/ui` keeps the controls, dialogs, the toast UI and overlay, and the `Button` the lock screen uses.
  - In the workspace, `packages/flyck/package.json` does not list them. Both declare `flyck` as a `workspace:*` devDependency and peer, so turbo's `^build` builds `flyck` first and the graph has no cycle.
  - U18's packing step adds `@flyck/ui` and `@flyck/style` at the shared version to the published `flyck` tarball's `dependencies`, and a pack test checks they are there. That delivers R3.
  - `flyck`'s plugin injects their registration by package name, so they need no app.json entry.
  - The alternatives were a third shared package, or keeping ui inside core. The third package adds a publish unit with no user-facing meaning. Keeping ui inside core contradicts the settled package list.
- KTD8. **Native: the core owns the delegate chain and exposes subscriber protocols. `flyck setup` generates the subscriber list from installed packages.**
  - The delegate chain is `FlyckAppDelegate`, `FlyckSceneDelegate` and `FlyckActivity`.
  - Feature modules implement `FlyckAppDelegateSubscriber`, `FlyckSceneSubscriber` and `FlyckActivityListener`, mirroring Expo's `ExpoAppDelegateSubscriber` and `ApplicationLifecycleListener`. Each declares them in a `flyck-module.json` in its package.
  - `flyck setup` writes `FlyckSubscribers.swift` and `FlyckSubscribers.kt` into the app, listing the installed ones.
  - The core calls subscribers in a defined order. On iOS, telemetry subscribes to `didFinishLaunching` at `early` priority, so it still starts before the bundle loads (R14).
  - On Android, telemetry keeps today's mechanism: the `TelemetryInitProvider` ContentProvider that its setup step writes into the app manifest. It runs before any Activity or headless bundle load, which no activity hook reaches. The core owns no `Application` class.
  - Helpers several features share move into the core native module as public API: `InstallToken`, `HeadlessJs`, `PermissionRequests`, `PrivacyShield` and `LockCover`, `AppLifecycleStore`, `SecureRandom`, and `DurableStore` (core offline state).
  - A generated list was chosen over static-initializer self-registration because it is explicit, testable, and survives dead-stripping in release builds.
- KTD9. **Native module names.**
  - The core module is `Flyck`: cxx namespace `flyck`, Kotlin package `com.margelo.nitro.flyck`, because nitrogen generates specs under `com.margelo.nitro.<namespace>` and imports implementations from the same package. Feature modules are `Flyck<Feature>` with namespace `flyck_<feature>` and Kotlin package `com.margelo.nitro.flyck_<feature>`. `dev.flyck.*` is used only for intent actions and task identifiers.
  - Nitro UI rejects names starting with `NitroUI` or `NitroModules`, and every module must pin the same `nitro-core` version. KTD11 makes that automatic.
  - Generated nitrogen output stays committed, one `nitrogen/generated` per package, as today.
- KTD10. **Native linking follows installation; the app.json entry gates JS, types and setup.**
  - Nitro UI's `discoverModules` links only the app's direct `dependencies` and `optionalDependencies`, which is why `flyck add` writes the app's own `package.json` (R5).
  - `flyck`'s dependencies on `@flyck/ui` and `@flyck/style` are transitive, so `flyck setup` also adds them as direct app dependencies, and `doctor` checks they're there.
  - Native linking and the generated subscriber list must agree. `flyck add` runs `flyck setup` at the end, and `doctor` fails when the generated subscriber files don't match the installed packages' `flyck-module.json` declarations.
- KTD11. **Lockstep versions with Changesets, and peers on `flyck`.**
  - One `fixed` group covers `flyck` and `@flyck/*`, entered into `pre` mode with tag `alpha`.
  - Feature packages declare `peerDependencies: { "flyck": "<same version>" }`. In the workspace that's `workspace:*`. The published tarballs must carry the concrete version, and U18 verifies that because Bun's rewrite of `workspace:` in peers is unconfirmed.
  - `flyck doctor` enforces equal versions (R16). This follows Expo's peer-on-`expo` plus doctor model.
- KTD12. **Publish by packing with Bun and publishing the tarballs with `npm publish --provenance` over npm trusted publishing (OIDC), from GitHub Actions in `ImRLopezAG/flyck`.** `bun publish` doesn't support provenance.
- KTD13. **Telemetry and devtools stop importing each other.** Both talk through the core instrumentation bus, which grows from `router/instrumentation.ts`. Devtools reads auth and telemetry state through contributions, not imports.
- KTD14. **Testing helpers live with their package.** Each feature exports its mocks from `@flyck/<name>/testing`, for example `mockBiometrics` from `@flyck/auth/testing`. `@flyck/testing` keeps the generic harness: router rendering, deep-link simulation, state and restore. This removes `testing`'s imports of every feature.
- KTD15. **Flags and purchases read the auth session through a core contribution, not by importing `@flyck/auth`.**
  - The core exposes the `context.auth` session that `@flyck/auth` contributes. `flags/connect.ts` and `purchases/connect.ts` read it from there.
  - Both packages work without auth installed, with no session.
  - This keeps optional packages from depending on other optional packages.
- KTD16. **`setup` steps declare `after` dependencies, and shared native-file writers live in `flyck/cli-kit`.**
  - Each step names the steps it must follow, for example notifications `after: ["activity"]`.
  - The CLI orders steps with a topological sort and errors on a cycle.
  - `flyck/cli-kit` holds `plist`, the manifest marker blocks, the usage-string helpers and `iosAppFolder`. Today they're spread across `cli/plist.ts`, `cli/usage-strings.ts` and `cli/splash.ts`.
- KTD17. **CLI discovery via a `flyck` field in each package's `package.json`.**
  - The field names its CLI module, which exports `commands`, `setup` steps and `doctor` checks.
  - `flyck` scans the app's direct dependencies for that field.
  - Expo has no precedent for package-provided commands, so this contract is new. It is versioned through KTD11's lockstep, so it can change freely during the alpha.
- KTD19. **Linking is a contribution, with claiming and non-claiming callback checks.** Packages contribute URL schemes, associated domains and never-route callback URLs. Core `planLinking`, `doctorLinking` and the linking plugin merge those contributions, so `@flyck/auth` adds its callback scheme without core knowing it and without `doctor` flagging it. The runtime contribution keeps both of today's variants: a claiming check (`claimAuthCallback`, used by `openUrl` and cold launch) and a non-claiming check (`isAuthCallback`, used by `resolveIncomingUrl` for push taps), so a push URL can never complete a pending sign-in.
- KTD18. **Root patches stay root-level for development and demo use only.** `gettext-parser` belongs to `@flyck/i18n` and `@tursodatabase/sync-react-native` to `@flyck/db` as documentation ownership only. They are the demo app's patches (KTD20), so no published package depends on them.

- KTD20. **Flyck is a wrapper over stock Nitro UI.**
  - Flyck owns routing and the route tree, typed options, build plugins, the CLI, feature packages and docs.
  - Nitro UI owns everything native: views, navigators, runtime and bundler.
  - No nitro-ui package is forked. The CLI never applies patches to a user's app.
  - `patches/` stays only for the demo app and for testing upstream PRs. No published package depends on it.
  - A feature that needs more than stock Nitro UI offers goes upstream (KTD23) and is gated until then (KTD22).
- KTD21. **Every patch area has one fate: already upstream, upstream PR, or adopt upstream's version.** The table below is the record. No fate is "ship the patch". A patch is deleted from `patches/` once a Nitro UI release that contains its replacement ships.
- KTD22. **Capability gating.** Flyck keeps its API (`headerSearch`, `statusBar`, `usePreventRemove` and so on). At startup it detects whether the installed Nitro UI supports each feature, first by probing for the native module or spec, then by the installed version range. An unsupported feature logs one dev warning ("needs nitro-ui >= x.y", with a link to the upstream PR) and does nothing. This fits the fail-closed registration design (KTD3). It applies only to presentation and native-behaviour features. Protecting options such as `biometric` and `permissions` never depend on Nitro UI patches, and R8a still applies to them. U20 builds it.
- KTD23. **Upstream contributions are drafts until the user says go.** One PR per patch area, prepared as a draft for the user's review (U21). Nothing is opened on a `margelo` repository without the user's explicit go-ahead in conversation. PRs go from the ImRLopezAG account (`gh auth switch -u ImRLopezAG` first).
- KTD24. **Android is Views plus Material Components.** Nitro UI depends on `com.google.android.material:material:1.14.0` and has no Compose today. Flyck's Android look uses what Nitro UI already links.
- KTD25. **The upstream watch list gates overlapping work.** `docs/upstream-watch.md` (U22) is checked at each wave start and on every Nitro UI release. Before building linking, platform resolution, keyboard or sheets work, check its rows.

### Nitro UI Patch Disposition

| Patch area | What it carries | Fate | Until then |
|---|---|---|---|
| `nitro-ui-cli`, `nitro-ui-harness` | Our backport of the #927 CLI and harness changes | **Deleted in U23.** 0.4.0 ships #927, and every hunk is in it (the patch reverse-applies to stock 0.4.0). | Nothing to carry. |
| `nitro-ui-bundler` | Was the #927 backport plus Release sourcemap retention | **Shrunk in U23** (12.2 KB to 2.2 KB). #927 covers everything except Release sourcemap retention: `-g` with `-output-source-map`, and keeping `.hbc.map`, `.js.map` and `.js` next to the bundle. That part becomes an **upstream PR** (new U21 candidate). | Sourcemaps for crash reporting need the patch. |
| `nitro-ui-navigation`, bug fixes | Spurious iOS pops; closing sheets when a stack is removed; the Android tab-pop crash; predictive back; the tab accessibility label | **Upstream PRs**, one per fix. The whole navigation patch (835 KB, with the feature rows below) was re-created unchanged on 0.4.0 in U23: it applies cleanly, and no hunk was already upstream. | Stock behaviour. Documented on the compatibility page (U16). |
| `nitro-ui-navigation`, features upstream is already building | Sheet detents and options (#976, #977, #978, #979); transitions (#1012, #875); full-screen back swipe (#1065) | **Adopt theirs.** Map Flyck's typed options onto their API when they land. | Gated (KTD22). |
| `nitro-ui-navigation`, features with nothing upstream | Header search bar; bar items and toolbar; per-screen status bar and orientation; `usePreventRemove` native blocking; the Reduce Motion fade; the Android Material look (`MaterialToolbar`, `MaterialSharedAxis`/`MaterialFadeThrough`, M3 tab roles, the sheet drag handle, `TextInputLayout` search) | **Upstream PRs**, capability-gated until merged | Gated (KTD22). |
| `nitro-ui-renderer` | The gesture-error part; `keyboardDismissMode`; Material dynamic colour; safe-area changes; strikethrough; default text colour and size redraw | Gesture-error part is covered by #925 (**adopt**), which is not in 0.4.0. The rest goes to **upstream PRs**. Re-created in U23 (41.2 KB to 42.4 KB): merged next to 0.4.0's `Label.lineCount`, `iosRenderer` and ScrollView `onScroll`, with nitrogen output regenerated. No hunk was already in 0.4.0. | Gated where a feature depends on it. |
| `nitro-ui-runtime` | Android headless JS; the splash hold release on Activity recreate | **Upstream PR.** Rebased onto #989 in U23 (9.5 KB to 9.3 KB): `NitroRuntimeHost.startBundled` runs `evaluateAsset` on the APK asset and copies nothing, and 0.4.0's no-fade splash exit (#1024) stays. | Background JS on Android is gated. |
| `nitro-ui-dev` | Saved-bundle fsync and empty-bundle rejection | **Upstream PR.** Re-created unchanged in U23 (9.6 KB); it applies cleanly to 0.4.0. | Stock behaviour. |
| `nitro-core` | Global error observer | **PR to margelo/nitro.** Optional, not required. | Telemetry skips native-dispatched errors. |

### High-Level Technical Design

How a feature reaches the running app after the split, using `@flyck/notifications` as the example:

```mermaid
flowchart TB
  subgraph App
    AJ[app.json bundler.plugins] --> NP["@flyck/notifications/plugin"]
    PJ[package.json direct dep] --> NL[Nitro UI autolinking]
  end
  subgraph Build["Bundler process"]
    NP -->|footer lines, Register keys, types import| BR["flyck/plugin build registry"]
    NP -->|prepend import virtual:flyck/ext/notifications| RE[router entry]
    BR --> GT[routeTree.gen.ts]
  end
  subgraph Runtime
    RE --> DE["defineExtension: route option 'notification', root option, lifecycle connect, overlay"]
    DE --> CR["flyck extension registry"]
    CR --> RT[createRouter, compose, Root]
  end
  subgraph Native
    NL --> FM[FlyckNotifications module]
    FS[flyck setup] -->|reads flyck-module.json| SUB[FlyckSubscribers.swift / .kt]
    SUB --> DLG[FlyckAppDelegate / FlyckActivity]
    DLG --> FM
  end
```

The contribution surface, as directional guidance:

```text
defineExtension({
  name: "@flyck/notifications",
  routeOptions: ["notification"],        // keys this package owns (R8)
  rootOptions: ["notification"],
  gates: [{ phase, run }],               // KTD6
  connect(router) -> disconnect,         // replaces createRouter's static connectors
  overlays: [Component],                 // Root.tsx render slots, ordered
  bootstrap(entry) ,                     // replaces entry/index.tsx globals
  devtools?, instrumentation?            // KTD13
})
```

### Sequencing

Run the U22 recheck at the start of every wave. Waves run in order. Within a wave, units are independent and can run in parallel worktrees. The full gate (Verification Contract) must be green before the next wave starts.

| Wave | Units | Why grouped |
|---|---|---|
| 1 | U1, U22 | Rename alone (KTD2), plus the upstream watch list, a doc with no code |
| 1b | U23 | Move to Nitro UI 0.4.0 before the contribution points are built, so every later wave targets the version Flyck ships on (user-directed, 2026-12-06) |
| 2 | U2, U3, U4, U5 | Core contribution points: runtime, build, primitives, native |
| 3 | U6, U20 | CLI discovery and `flyck add`, needed by every extraction. Capability gating, placed before every unit that would otherwise depend on a Nitro UI patch (U7 onward) |
| 4 | U7 | `@flyck/style` and `@flyck/ui`, which every later package imports |
| 5 | U8, U9, U10, U14 | Leaves, i18n, activity/notifications/permissions, and `db`: all need only U7 |
| 6 | U11, U17 | Auth (needs U10) and the starter (needs U6, U7) |
| 7 | U12, U13 | Flags and purchases, and telemetry: both need U11 |
| 8 | U15 | Devtools and testing, after every feature exists |
| 9 | U16 | Examples and docs |
| 10 | U18 | Versioning, packing and the minimal-app check |
| 11 | U19 | User-gated history rewrite and first publish |
| Any, from wave 2 | U24 | App icons. Not a blocker for any wave. It runs in a free builder slot from wave 2. It touches only a new `cli/icon.ts`, an additive `icon` key in the plugin options, the notification small-icon wiring, the examples' native folders and a docs page |
| Any, from wave 3 | U21 | Upstream PR drafts. Not a blocker for any wave, because gating (U20) covers unmerged work. User-gated before anything is opened |

### Wave results

**Wave 2 (U2, U3, U4, U5, plus U24), closed 2026-12-06 at `e23ef5a0`.** Gate: 1,221 router tests, 43 style tests and 65 example tests.
- **Device checks:**
  - harness on iOS 180–184/190 and Android 183–185/187, against bases of 183/190 and 183/187;
  - setup is idempotent on sync-lab and kitchen-sink;
  - the prelude is the first import;
  - biometric and camera routes ask and fail closed when nothing is enrolled;
  - start-up with the generated subscriber list is clean;
  - toast and notification-tap routing work on both platforms;
  - app icons show on the iOS home screen in light and dark, and on Android in the drawer and as a themed icon. Notification and Live Update small icons show.
- **The review** (gpt-6-astra) found one blocker, two majors and two minors, all fixed in `fix/flyck-wave-2-review`:
  - **The blocker:** protecting options silently did nothing without registration. The core now reserves `biometric` and `permissions`, and using either without its owner throws.
  - **A missing `FlyckSubscribers`** now stops start-up.
  - **Setup checks containment** on every write and deletion.
  - **Icon ownership** is recorded in `.flyck/generated-icons.json`.
  - **PNG structure** is validated.
- **Device verification** added `flyck/testing` and `flyck/internal` registering the built-in features, because device tests render without the app entry.
- **Notes for later units:**
  - **U6:** add a `doctor` check for stale generated subscriber files. Settle the setup drift on the examples, which keeps being reverted: chat's `tsconfig.json` `moduleSuffixes` and todo-rest's `styles.xml`.
  - **U8:** extract the splash implementation and registration. Keep `entry/firstLoad.ts` and `entry/staticSplash.ts` in the core.
  - **Extraction units:**
    - move each feature's `register.ts`, subscriber classes and `flyck-module.json` entries into its package;
    - remove that feature's line from `extensions/in-tree.ts`, which is the import check's one exemption;
    - make `IncomingUrlStore` public.
  - **U13:** declare the `telemetry` option and register its runtime extension together.
  - **U17:** create-flyck's `.gitignore` needs `routeTree.prelude.gen.ts`.
  - **Any package** that calls `declareOptionKeys` needs a matching runtime `defineExtension`.
  - `permissionComponent` and the root `auth` option are checked only through the prelude metadata.
- **Follow-ups:**
  - **Release-blocking: the iOS Sentry crash.** It's an intermittent SIGABRT in Sentry's HTTP transport, creating an `NSURLSession` task on an invalidated session after consent turns off while saved reports are uploading. It's seen since 2026-12-05, before the split. The fix is in the consent-off path of `TelemetrySentry.swift`.
  - **iOS keeps JS callbacks after a runtime reload:** `HybridIncomingUrls` and `HybridNotifications` keep JS callbacks across a reload. This predates the split.
  - **Known iOS timeouts:** SwipeActions, the route-forms pop-to-root, and the occasional selected-tab pop.
  - **Flaky on Android:** row-accessibility and the status-orientation next-frame test.
  - **Unverified:**
    - devtools sitting below the lock screen, which needs an enrolled fingerprint or a working keychain;
    - the iOS dark and tinted icon appearances, since the Home Screen Customize menu can't be reached with the device tool;
    - the placeholder icons in the iOS notification banner and the Android shade, which are probably a system icon cache;
    - the Android headless task's JS body, because WorkManager's 15-minute period can't be shortened on the emulator.

**Wave 3 (U6, U20), closed 2026-12-06 at `c7f82d53`.** The gate passes: 1,257 router tests and 43 style tests.
- **U6:**
  - **Discovery:** the CLI discovers commands, setup steps and doctor checks from installed packages. Setup steps are ordered by `after`, a cycle fails before any step runs, and icons run last.
  - **`flyck add`:** validates the name, rejecting URL, git and file specifiers. It installs with no shell, pins the exact core version, registers the plugin once and runs setup.
  - **Setup on the examples:** setup's output on them was correct and is now committed. All 7 run setup twice with no diff.
- **U20:** the capability table, with probe-first detection and one dev warning per unsupported feature.
  - **Stock 0.4.0 proof:** with no Nitro UI patches, the settings example rendered, navigated and logged 4 warnings on iOS: `defaultTextStyle`, `headerAppearance`, `reduceMotionFade`, and `tabBarOptions` (#1238). It no longer crashes on `useTabAccessoryPlacement` or `fullScreen`, and the 16 ms text-colour retry loop is gone. Not run on Android.
  - **With the patches on:** iOS 184/190 and Android 184/187, all known failures.
- **The review (gpt-6-astra)** found two `doctor` gaps, both fixed:
  - isolated pnpm and bun layouts are now resolved from real paths, so duplicate Flyck copies are reported;
  - `doctor` now lists unsupported Nitro UI features as warnings.
- **An existing bug, fixed:** typing in the header search on an index route never filtered, because `/search/` didn't match `/search`. Verified on Android.
- **Docs:**
  - installed Flyck plugins are trusted code, and path containment protects against mistakes, not hostile plugins;
  - on stock Nitro UI, `fullScreen` falls back to a modal.
- **Follow-ups:**
  - **The search fix on iOS:** check it on a device.
  - **`doctor`'s capability report is version-only:** Node can't load the native probes, so a patched demo app such as kitchen-sink lists every feature as missing.
  - **A failed install can leave `package.json` ahead of the lockfile** after the promotion step.
  - **Until U7, `doctor` reports `@flyck/ui` missing** on sync-lab.
  - **U16's compatibility page and U21** read `capabilityTable`; U21 sets each row's `minVersion` when its upstream PR ships.

**Wave 4 (U7), closed 2026-12-07.** `@flyck/ui` and `@flyck/style` were extracted, merged at `9d6e812c`. Review fixes followed at `ccee091c`, and a stock-types fix at `db74a1d3`.
- **What U7 changed:**
  - `@flyck/ui` has its own native module (`flyck_ui`), and `flyck` imports no UI code.
  - The theme stays in the core, and `@flyck/style` only provides `provideThemeStyles`.
  - Device checks found three faults, all fixed: the native namespace loader, a duplicated iOS `topViewController`, and plugin loading through ESM exports.
- **The review (gpt-6-astra)** led to these fixes:
  - built-in plugins also resolve from the installed `flyck` in nested and isolated installs;
  - ui and style declare every dependency their published types import;
  - the toast route-tree test runs against the real ui plugin;
  - a parity test guards the duplicated iOS presenter lookup.
- **The packed isolated-consumer check** found `flyck` re-exporting the patch-only `TabBarLabelVisibility` and `TabBarMinimizeBehavior`. They are now `flyck`'s own types, and `capabilities/stockImports.test.ts` fails if any published source imports or re-exports a name only our patches add.
- **Devices:**
  - **Android:** the Fable critic checked it at `9d6e812c`, and the build commit was recorded. Controls, restyle after a live switch, snackbar above the tab bar, sheets, tab icons, the Material look and search filtering all hold.
  - **iOS:** checked at `db74a1d3` on a dedicated simulator created for this work (`C63C6AE2`), because other sessions held the shared iPhones. Harness 183/190, all known or environment failures. Typing in a real header search field filters, which closes wave 3's check for screens that aren't index routes.
  - **A reported Android stale-colour bug** did not reproduce on the base or the head, with pixels checked. It was probably a JS bundle from another worker's dev server. Workers now run their own dev server and record the bundle commit.
- **Follow-ups**, all existing before this wave:
  - the Android carousel layout;
  - the iOS action sheet anchors to the screen bottom;
  - bottom-sheet content is off-centre;
  - the iOS toast overlaps the tab accessory (`HybridToastOverlay.swift` doesn't measure it);
  - kitchen-sink's iOS Search tab has no typeable field, and its deep link opens a second Search screen, so typing on an index route stays verified only by a unit test;
  - search-lab's scope bar disappears after a cancel;
  - sync-lab's iOS swipe list stays white in dark;
  - the Appearance control highlights Light or Dark when System is chosen;
  - "1 results".
- **For U18:** make the packed isolated-consumer `tsc` check a standing step. Consumers need `moduleResolution: bundler`. With `skipLibCheck` off, third-party type noise remains.

**Wave 5 (U8, U9, U10, U14), closed 2026-12-07 at `049919e8`.** Ten packages were extracted:
- `@flyck/i18n`;
- `@flyck/db`, with the narrowed `Database` API and the C++ Turso binding kept as `FlyckDb`;
- `@flyck/forms`, `share`, `spotlight`, `env`, `tasks` and `splash`;
- `@flyck/activity`, `notifications` and `permissions`.

The gate passes across 14 packages, with 872 core tests.

**Merging and review**
- The U10 merge had 19 conflicts with U8. Lists and exports took both removals; dependencies and kit exports took both additions; generated files were regenerated rather than merged.
- The review found three majors, all fixed:
  - **db:** overlapping sibling savepoints let rolled-back writes commit. Sibling transactions are now serialized per scope.
  - **setup:** uninstalling a package left its generated blocks behind. Android's leftover share provider crashed the app at launch. Setup now records which blocks each package owns in `.flyck/generated-blocks.json` and removes them, and older marker blocks are recognised too.
  - **spotlight:** the result subscribers had stayed in the core. They now live in `@flyck/spotlight`.
- The obsolete iOS `TaskDispatcher` is gone.

**Devices**
- **Fixed on the way:**
  - The harnesses now register the split-out packages.
  - **Android splash hang:** notes-offline hung on the splash after a note was written. Cause: a custom `NitroViewGroup` row left with a stranded layout request, while stock `nitro-ui-renderer` 0.4.0 keeps the launch screen up while any layout is pending. It predates U14 and is fixed in `@flyck/ui` (`StrandedLayout`). Any new custom `NitroViewGroup` must call it from `requestLayout()`.
  - **Sharing files:** `share` now resolves app-relative paths against the transfers base folder and rejects paths that escape it.
- **Passed on both platforms:**
  - in-place language switching, which survives a relaunch, plus the Spanish leave dialog;
  - offline writes surviving a relaunch, with the outbox syncing;
  - Spotlight result routing (on Android);
  - background jobs and transfers;
  - permission prompts and fail-closed;
  - notification taps from a killed app, the Android white small icon, Live Updates and shortcuts.
- **Package removal:** removing `@flyck/share` or `@flyck/tasks` and re-running setup leaves no stale blocks, and Android cold-starts with no crash.
- **The iOS Sentry crash** (consent off while saved reports upload) was fixed in `7200adbd`: Sentry's session is gated rather than invalidated, and the tab-accessory test passed 6 times in a row with saved reports present.

**Publication blocker:** `@flyck/db` sync depends on our Turso 0.8.4 patch (`setHttpImpl`). It must be upstreamed or replaced before U19; any upstream PR needs the user's go-ahead.

**Follow-ups**
- **Not verified:**
  - tapping a real Spotlight result on iOS, which the device tool can't type into;
  - an iOS file share;
  - iOS foreground notifications on a fresh simulator.
- **Setup:** it never removes `UIBackgroundModes` a package added.
- **Known setup limits:**
  - importing `@flyck/i18n` without its plugin leaves `virtual:flyck/i18n/intl` unresolved;
  - a db child transaction that uses the parent's database object waits forever (use the callback's).
- **CI:** the native consent shell (`test/native/telemetry-consent.swift`) isn't run by `bun run test`, and should join CI in U18.
- **Upstream candidate:** `shouldKeepSplashScreen` holding on a stranded layout request in stock `nitro-ui-renderer`.

**Wave 6 (U11, U17), closed 2026-12-07 at `5857623c`.**
- **U11:** extracted `@flyck/auth`, including the workos, better-auth and oidc subpaths, the AuthNative spec, biometrics and `@flyck/auth/testing`.
- **U17:** added the `create-flyck` starter, which uses stock Nitro UI 0.4.0, no patches, an `@/*` alias, a default icon, ProMotion and a `.gitignore` covering the prelude and `.env*`.
- **Gate:** flyck 802, auth 84, create-flyck 38.

**Stock Nitro UI compatibility (native).** A fresh `create-flyck` app built on iOS but failed on Android. Our published Kotlin imported names that exist only in our patches: `NitroRuntimeHost` (in the core, tasks and notifications) and `MaterialSeed` (in the core).
- `PatchedNitroUi.kt` now reaches them by reflection. When they are missing it logs one warning and does nothing.
- R8 keep rules preserve the reflected names, checked with `dexdump` on a minified release.
- `nativeStockImports.test.ts` guards Kotlin and Swift against patch-only names.
- On stock Nitro UI, Android degrades as follows:
  - background workers skip with a warning;
  - `finishInBackground` pauses with the Activity;
  - silent-push handlers are skipped;
  - the navigation bars keep stock colours.
- A fresh stock app now builds and runs on both platforms.

**The review** found three issues, all fixed:
- **Screen privacy depended on auth.** The core now owns the app-switcher cover: `ScreenSecuritySceneSubscriber` covers on resign-active on iOS, and a core `PrivacyActivityListener` handles Android. `@flyck/auth` keeps only `LockCoverActivityListener`.
- **R8 keep rules** were missing for the reflected names. They are now added.
- **`create-flyck` accepted bundle ids that iOS rejects.** Underscores are now refused, and hyphens map to underscores for the Android package name.

Device checks then found two `WindowLeaked` errors when Android recreates the Activity, one from the switcher cover and one from the lock cover. Both are fixed: neither covers an Activity being torn down, and both drop their window on destroy.

**Devices**
- **Harness:** Android 184/187, iOS 182/190, both with only known failures.
- **Auth on Android, all passing:**
  - the redirect to login;
  - sign-in, including chat's OIDC flow;
  - `biometric` failing closed when nothing is enrolled, then prompting and unlocking once enrolled;
  - the app lock;
  - a blank Recents card;
  - sign-out landing on login.
- **Auth on iOS:** the redirect, sign-in and biometric prompt pass. The lock, switcher cover and sign-out persistence are blocked by keychain -34018 on unsigned simulators.
- **Privacy:**
  - **Without auth** (a temporary secure route in notes-offline, since removed): Recents is blank, including after a recreation, with no leak.
  - **With the app lock** in sync-lab: one lock window sits above the app, it comes back after a recreation, and unlocking removes it.
  - **iOS:** agent-device can't capture the app switcher, so iOS relies on the `secure-screens` harness and the core-subscriber test.

**Follow-ups**
- **Starter template:**
  - its `Text` raises 3 `iosRenderer` dev hints;
  - it lists `@flyck/ui` and `@flyck/style` directly and pins `@flyck/*` at 0.0.0, which U18 resolves;
  - release builds sign with the debug keystore, documented as development only.
- **`bun create flyck`** is untested until the packages are published.
- **The reflective `JSRuntime.setActive`** reaches an internal Nitro UI API, which is a compatibility risk.
- **The native guard** is a regex heuristic, not proof by compilation. A real stock build belongs in U18's CI.
- **Device tooling:** agent-device has no rotate or fingerprint command, so those steps used `adb`.

**Wave 7 (U12, U13), closed 2026-12-07 at `ea38c469`.** It extracted `@flyck/flags` and `@flyck/purchases` (neither depends on auth) and `@flyck/telemetry`.
- **Telemetry:** crash reporting starts before JS. The iOS early subscriber and Android's `TelemetryInitProvider` are both declared through the `generated` hook, so uninstalling the package removes the provider. The Sentry consent gate moved intact. The native consent shells run through `test:native`.
- **One shared bus:** `publishInstrumentation` and `observeInstrumentation` in `router/featureEvents.ts`, exported from `flyck/kit`, carry `auth`, `exposure` and `purchase` events. Flags and purchases publish through `reportExposure` and `reportPurchase`. Devtools has its own development stream, separate from the consented telemetry stream.
- **Merge:** the orchestrator resolved the U13 merge and deleted U12's separate bus and U13's temporary bridge. `plugin/features.ts` was removed, because no built-in feature remains.
- **Review fixes:**
  - `flyck add flags` and `flyck add purchases` failed for lack of a CLI declaration; both packages now have one;
  - the devtools server forwards `instrumentation` messages;
  - `flag` is a reserved protecting option owned by `@flyck/flags` (`variant` is not reserved, since it only picks a screen);
  - the entitlement guard checks refresh health;
  - `optionDeclarations` is exported from `flyck/plugin`.
- **Purchases offline (user decision, 2026-12-07):**
  - **Unreachable store:** a store that can't be reached keeps an unexpired cached grant.
  - **Definite answer:** a definite store answer (refund, revocation, expiry, or not owned) removes access at once.
  - **Expired or never verified:** an expired cache counts as not owned, and an app the store has never verified stays closed.
  - **Where grants live:** in memory only, from the last successful answer, so editing app storage can't extend one.
  - **Expiry source:** iOS reads StoreKit's `expirationDate`. Android has no expiry, so a grant lasts until the store's next answer or an app restart.
- **Devices:** harness iOS 182/190 and Android 182/187, all known or environment failures.
  - **Flags:** routes behind a flag respect it through deep links; variants and exposures reach PostHog and devtools.
  - **Purchases:** the paywall opens as a modal from a deep link, and an unavailable store fails gracefully.
  - **Telemetry:** with consent off, nothing uploads; once granted, the queue sends as one batch. Privacy blur keeps real ids out.
  - **Removing `@flyck/telemetry`:** it removes the provider, and the app still cold-starts.
  - **Review fixes on device:** a fresh-app `flyck add` works, `flag` fails closed without the package, and exposures appear in the devtools panel.

**Follow-ups**
- **Core bug:** when a flag gate holds a pending match, `startTransition` (`router/createRouter.ts:255`) reports it as rendered. Router-core's scroll restoration then calls the browser-only `scrollTo` and logs a console error ("1 Error"). It needs a small fix with a test.
- **Not verified:** purchase and restore against a real store, which needs a StoreKit config launched from Xcode or a Play test track. Purchase events in devtools. A native crash before JS. Android telemetry uploads, because the emulator has no DNS.
- **Smaller issues:**
  - the exposure event reports `route: "__root__"`;
  - the iOS paywall product line is blank without a StoreKit config, and its content draws under the header;
  - a blocked flag gate shows not-found rather than redirecting;
  - the devtools panel doesn't replay exposures that came before it opened;
  - `flyck add` writes the bare version `0.0.0`, which is for U18 to fix;
  - a running dev server rewrites `routeTree.gen.ts` from the `app.json` it read at startup.

**Wave 8 (U15), closed 2026-12-07 at `6e2aef30`.** `@flyck/devtools` and `@flyck/testing` were extracted, and the feature mocks moved to each package's `/testing` subpath. Only theme is still registered in the core.
- **Router fix:** with a gate holding a pending match, `startTransition` reported a still-pending commit as rendered. Router-core's scroll restoration then called the browser-only `scrollTo`, which logged the "1 Error" badge on both platforms. Now only a pending fallback that is actually shown counts as rendered, and router-core's scroll restoration is off on native. That relies on the private `_scroll.r` flag, and `rendered.test.tsx` guards against a router-core upgrade reinstalling it, including through `router.update()`. Confirmed on devices: across three cold runs per platform, there was no badge.
- **Review fixes:**
  - `mockScreenSecurity` moved to `flyck/kit/testing`, and `productionEntries.test.ts` blocks `mock*` exports from production entries.
  - **Devtools (user decision):** it gets a 256-bit session token per dev-server run.
    - The bus checks it in constant time before the WebSocket upgrade. `/__flyck/push` needs it too.
    - Window ownership is exclusive, and the panel link is written to `.flyck/devtools-url` (mode 0600).
    - Every build in one dev-server process shares the token, so iOS and Android connect together.
    - **Known limit:** the token ships in the development bundle, so a local process that fetches the bundle can read it.
- **Devtools relaunch** used to open Nitro UI's "Dev Servers" picker, which predates the split. It now calls the dev client's `DevBundles.openAfterRestart` before `reloadRuntime()`.
- **Devices:**
  - **Harness:** iOS 182/190 and Android 182/187, with known failures only.
  - **Devtools panel:** it connects through the token link on both platforms, Linking reaches both apps, and a missing or wrong token is refused while the app stays connected.
  - **Overlay order:** devtools sits below the lock on Android. On iOS the lock is blocked by keychain -34018.
  - **Kitchen-sink:** push, back, tabs and search work.

**Follow-ups**
- **Android list scroll on back (upstream candidate):** a hidden screen gets one layout pass at full window height without its bars. The stock `ScrollView` then clamps its offset, which cuts the scroll position back by the top bar and tab bar heights (442 px). It predates the split and belongs to Nitro UI's Android navigation.
- **Devtools panel with both platforms:** iOS and Android both name their window `main`, so with both connected the panel shows only the first.
- **Header-search typing on iOS:** still can't be automated with agent-device.

**Wave 9 (U16), closed 2026-12-07 at `374dc84b`.**
- **Examples:** every example now gets its features from `flyck add`, and the entries each one didn't use were removed. All seven examples build on iOS and Android and reach their first screen with no errors.
- **Docs:**
  - `bun create flyck` install;
  - a page per package;
  - an "Adding features" guide;
  - a Nitro UI compatibility page generated from `capabilityTable`;
  - an API reference for every package. `flyck/internal` is left out, and test-only entries sit under "Testing utilities".
  - A docs lint runs inside `bun run test`.
- **`flyck add` changes:**
  - **Workspace protocol, decided per package:** a package gets `workspace:*` only when the workspace contains it at the core's version. If it isn't in the workspace, the exact version is written. If the workspace has it at a different version, `flyck add` refuses.
  - **Version check:** the installed version is read from the app's `node_modules` before `flyck add` reports success.
  - **More packages:** packages with no CLI (ui, style, forms, `device-*`) are added as a plain dependency. env and spotlight declare their default plugins, and `flyck add tasks` registers its plugin.
  - **Still manual:** the telemetry entry (printed, by design), the devtools and testing devDependencies, style's tailwind and stylex plugins, and auth's `callback`.
- **The review** found that `flyck add` decided `workspace:*` from the core alone. It is now decided per package as above. The API reference listed internals and mocks, and the devtools docs overstated the token's local-process protection. All three are fixed.
- **Devices:**
  - **Harness:** sync-lab on iOS 182/190 and Android 182/187, with only known failures. The plugin order that `flyck add` writes doesn't matter.
  - **chat:** removing `@flyck/permissions` was correct. On Android, chat still asks for notification permission and shows a foreground notification. On iOS this is checked in code only, because sign-in stops at keychain -34018.
  - **todo-rest:** with its REST server running, the error badge is gone and the list loads.
- **Follow-ups:**
  - `routing/gated-features` still describes Nitro UI 0.3.0.
  - The `@flyck/device-*` packages haven't been checked against the split.
  - Every row of the compatibility page reads "No release yet" until upstream ships.
  - The emulator's clock drifts about 66 s behind the host, which breaks OIDC token checks. The device-gotchas memory records the workaround.

**Wave 10 (U18), closed 2026-12-07 at `aeceb971`.**
- **Release prep:**
  - **Versioning:** a changesets fixed group in alpha pre mode. A dry run moves every package together to `0.0.1-alpha.0`.
  - **Packing:** `scripts/pack-all.ts` packs and checks 25 tarballs. The packed isolated consumer type-checks 95 entries, now with `skipLibCheck: false` too.
  - **CI:** `ci.yml` runs the gate, type tests, the native shell tests, the docs, the packed consumer, a minimal-app build on stock Nitro UI, and `check:stock-turso`.
  - **Publishing stays off:** `release.yml` runs only by hand and fails a guard until publishing is enabled. Nothing was pushed or published.
- **`@flyck/db` on stock Turso 0.8.4:** it reads `setHttpImpl` only when the SDK has it. Without it, sync stays off with one dev warning. The published devtools, style and i18n declarations now type-check without `skipLibCheck`.
- **The review** confirmed the release workflow is safely off and the 25 tarballs are clean. It found two problems, both fixed:
  - **Unpinned actions:** GitHub Actions weren't pinned to commit SHAs. They are now, with a guard test.
  - **Unchecked tarballs:** pack-all didn't reject `.env` files, `.flyck`, tests, source maps or `file:`/local dependencies. It now does.
- **Devices, on the Mac Studio (iOS 27.2, Android 17):**
  - **Harness:** sync-lab passes 183/190 on iOS and 184/187 on Android, with only known failures (OIDC and Better Auth without local servers, and the status-bar hiding assertion).
  - **Minimal stock app:** reaches its first route on both platforms.
  - **kitchen-sink:** push, back, tabs and header search work.
  - **notes-offline sync:** works on both platforms. An offline note survives a relaunch and reaches the server once it's back. On iOS that took a tap on retry. The "setHttpImpl is missing" warning never appeared.
- **Follow-ups:**
  - CI hasn't run on GitHub yet, because `act` and Docker weren't available.
  - The tarballs are still at `0.0.0`. The real prerelease version bump happens in U19.
  - Sync on stock Turso needs the `setHttpImpl` change upstream.

**Wave 11 (U19 preparation), 2026-12-07.**
- **Test purge** before CI goes public, modelled on pingdotgg/t3code #22557 and #49319. Low-signal tests were cut: type-redundant checks, trivial wrappers, mock mirrors, copy checks, duplicates, real-timer waits. Routing, sync, auth, privacy, purchases, CLI file safety, every guard and every fix-linked test were kept.
  - About 60 of 1,560 tests went: core 672 → 657, feature packages 548 → 509, the rest 337 → 333. Two slow tests now use fake timers or microtasks.
  - The review restored two over-cuts: the overlay order, which keeps the lock cover above the devtools URL, and the full-swipe opt-out on destructive rows.
- **Release setup, like cvx-kit:**
  - `release.yml` runs on a `v*` tag through npm trusted publishing (OIDC) in an `npm` environment, with no token anywhere.
  - It publishes only if the tagged commit is on main and CI passed on it, and only if the tag equals the shared version.
  - It publishes under the prerelease id, and never a prerelease as `latest`. It skips versions already on npm and creates a GitHub prerelease from the changelog.
  - `ci.yml` runs on pushes to main and on pull requests.
  - There is an MIT `LICENSE` and a public README.
  - Every package is at `0.0.1-alpha.0`. A patch changeset was used: a minor one jumps to `1.0.0` because the packages are each other's peers.
- **The review** found two over-cuts, a shallow main-ancestry fetch, a `latest` prerelease id, release notes that ran after publishing, a non-idempotent GitHub release step and CI concurrency on main. All are fixed.
- **History:** rewritten in a fresh clone with `git-filter-repo`. The old work address became the Gmail address in commit metadata, and was replaced in this plan's text. The result is pushed as `main` only, with no tags.

### Assumptions

- Wave F of the alpha plan (U83 configurable paths, U17 docs) merges before U1 starts. U1 renames whatever U83 and U17 produced.
- Nitro UI has no release newer than 0.3.0 when this work starts. Features that need unreleased upstream work stay gated (KTD22). (Superseded 2026-12-06: Nitro UI 0.4.0 is on npm, with #927 and #989 merged. U23 moves to it right after U1, by the user's decision.)
- The example apps `settings`, `chat` and `kitchen-sink` exist on the alpha branch by then, and each extraction unit updates their imports alongside sync-lab's.

---

## Implementation Units

| U-ID | Title | Key files | Depends on |
|---|---|---|---|
| U1 | Rename nitro-router to flyck | `packages/flyck/**`, examples, docs, native names | wave F merged |
| U2 | Runtime extension registry | `packages/flyck/src/extensions/**`, `router/createRouter.ts`, `router/route.ts`, `middleware/compose.ts`, `entry/**` | U1 |
| U3 | Build-time contributions and footer | `packages/flyck/src/plugin/{index,footer,generate,options,registry}.ts` | U1 |
| U4 | Move core primitives out of ui and activity | `packages/flyck/src/{navigation,ui-core}/**` | U1 |
| U5 | Native subscriber protocols and shared helpers | `packages/flyck/ios/**`, `packages/flyck/android/**`, `flyck-module.json` | U1 |
| U6 | CLI discovery, cli-kit and `flyck add` | `packages/flyck/src/cli/**`, `packages/flyck/src/cli-kit/**` | U2, U3, U5 |
| U7 | Extract `@flyck/style` and `@flyck/ui` | `packages/style`, `packages/ui` | U2–U6, U20 |
| U8 | Extract forms, share, spotlight, env, tasks, splash | `packages/{forms,share,spotlight,env,tasks,splash}` | U7 |
| U9 | Extract `@flyck/i18n` | `packages/i18n` | U7 |
| U10 | Extract activity, notifications, permissions | `packages/{activity,notifications,permissions}` | U7 |
| U11 | Extract `@flyck/auth` | `packages/auth` | U10 |
| U12 | Extract flags and purchases | `packages/{flags,purchases}` | U11 |
| U13 | Extract `@flyck/telemetry` | `packages/telemetry` | U11 |
| U14 | Extract `@flyck/db` with the narrowed API | `packages/db` | U7 |
| U15 | Extract devtools and testing | `packages/{devtools,testing}` | U8–U14 |
| U16 | Examples and docs on `@flyck/*` | `packages/examples/**`, `apps/docs/**` | U15 |
| U17 | `create-flyck` starter | `packages/create-flyck` | U6, U7 |
| U18 | Lockstep versioning, packing and the minimal-app check | `.changeset/**`, `.github/workflows/**`, root `package.json` | U16, U17 |
| U19 | History rewrite, remote and first alpha publish | repo history, `ImRLopezAG/flyck` | U18, U20, user go-ahead |
| U20 | Capability gating for Nitro UI features | `packages/flyck/src/capabilities/**` | U2, U3 |
| U21 | Upstream contributions, one PR per patch area | `docs/upstream-prs/**`, drafts only | U20, user go-ahead per PR |
| U22 | Upstream watch list | `docs/upstream-watch.md` | none |
| U23 | Move to Nitro UI 0.4.0 | root and example `package.json`, `bun.lock`, `patches/**`, native projects | U1 |
| U24 | App icons generated by setup | `packages/flyck/src/cli/icon.ts`, `plugin/options.ts`, `cli/{setup,doctor}.ts`, notifications and Live Updates icon wiring, examples, `apps/docs` | U1, U23 |

### U1. Rename nitro-router to flyck

**Goal:** Every `nitro-router` surface becomes Flyck while the code is still one package (R17, KTD2).

**Requirements:** R1, R17

**Dependencies:** wave F of the alpha plan merged

**Files:**
- `apps/router/**` moves to `packages/flyck/**`. Package name `flyck`, bin `flyck`.
- `packages/style`, `packages/turso` and `packages/splash` take the names `@flyck/style`, `@flyck/turso` (until U14) and `@flyck/splash`.
- Generator and plugin strings: `packages/flyck/src/plugin/{generate,rewriteImports,platform,slots,virtualEntry,footer}.ts`, `plugin/env/index.ts` (`ENV_MODULE`), `plugin/ui/platformImportGuard.ts`.
- CLI plugin-entry names: `packages/flyck/src/cli/{splash,notifications,permissions,telemetry}.ts`, `plugin/{notifications,permissions}.ts`.
- Native: `packages/flyck/nitro.json` (module `Flyck`, namespace `flyck`), `ios/NitroRouter*.swift`, `android/**/NitroRouter*.kt`, resource and theme names, intent actions `dev.flyck.*`, the proguard file, and the manifest and plist marker text.
- Examples: `packages/examples/*/**` imports, `app.json`, and the native subclasses and manifests.
- Docs: `apps/docs/**`. Root: `package.json` name and `dev` filter, `turbo.json`.
- Tests: the existing suites under `packages/flyck/src/**/*.test.ts`, `packages/flyck/test/types/**`, and `packages/examples/sync-lab/__tests__/**`.

**Approach:**
1. Move the directory, then rename the package and the bin.
2. Rename virtual ids to `virtual:flyck/*`, plugin names to `flyck:*`, and the cache dir to `node_modules/.cache/flyck`.
3. Change the generated `declare module` and import rewriting to target `flyck`.
4. Rename native module, class, resource and marker names per KTD9, including the marker text already written into the example apps' manifests and plists.
5. Update example and docs imports and app.json entries.

**Execution note:** Mostly mechanical. Prove it with the full gate and the native builds, not new unit tests.

**Patterns to follow:** the `packages/style` extraction for package shape. The `// <tag> — begin/end` markers show feature seams to keep intact.

**Test scenarios:**
- The existing unit, type and harness suites pass with only renamed specifiers.
- A route file scaffolded by the generator imports from `flyck`.
- `routeTree.gen.ts` declares `module 'flyck'` and imports `RootAuth` from `flyck`.
- `flyck setup` on sync-lab after the rename changes nothing, because the renamed marker blocks are already its own.
- A grep for `nitro-router`, `NitroRouter` and `nitrorouter` outside the R17 exemptions returns nothing.

**Verification:** the full gate is green; sync-lab builds and runs its iOS harness; the rename grep is clean.

**Result (2026-12-06):** merged into `refactor/flyck-split` at `ab785c4d`. The rename is a clean break with no migration: nitro-router was never published, so the only installs are development builds. The wave 1 review listed what an in-place upgrade of such an install would lose, and none of it is migrated:
- stored data under the old names (the durable store and offline queue, MMKV ids, secure-store services and keystore aliases, auth adapter storage keys, telemetry consent, theme, locale, push tokens, notification and background-work ids, transfers, search indexes, widget preferences);
- setup's old `nitro-router` marker blocks in manifests and plists, which `flyck setup` does not recognise.

Development apps reinstall and rerun `flyck setup` on a fresh native project. Once Flyck is published, any rename of a stored key or marker needs a migration.

### U2. Runtime extension registry

**Goal:** The core reaches features only through `defineExtension` contributions, and stops importing them at runtime (R6, R7, R8, R8a, R11).

**Requirements:** R6, R7, R8, R8a, R11

**Dependencies:** U1

**Files:**
- Create: `packages/flyck/src/extensions/{define,registry,gates,overlays,index}.ts`, plus tests `packages/flyck/src/extensions/registry.test.ts`, `gates.test.ts`, `overlays.test.ts`.
- Modify `packages/flyck/src/router/createRouter.ts`: remove the static connectors at lines 349–425 and the imports at 1–3, 34 and 77–92.
- Modify `router/route.ts`: replace the flags, db and auth wiring in the constructor at lines 248–286 with contributions.
- Modify `middleware/compose.ts` (phases, per KTD6), `entry/index.tsx` and `entry/Root.tsx` (overlays and bootstrap), `router/Matches.tsx` and `router/defaults.tsx` (permission component through a contribution), and `native/OutletStack.tsx` (devtools hooks through instrumentation, per KTD13).

**Approach:**
1. Add the registry and `defineExtension`, which records contribution lists and throws on duplicate option keys.
2. Convert each existing registry (KTD3) into a contribution type while keeping its call sites.
3. While features are still in-tree, move each feature's wiring into a per-feature `register.ts` that calls `defineExtension`, imported from a temporary in-tree registration list. It becomes the package's `/register` entry on extraction (KTD3).
4. Make `createRouter` and `route.ts` iterate contributions.
5. Make `compose.ts` build its order from gate phases.

At the end, an import-graph check shows no core directory importing a feature directory. Wave 4 onward then moves each `register.ts` into its package unchanged.

**Technical design:** see the contribution surface in High-Level Technical Design.

**Patterns to follow:** `permissions/runtime.ts` (`configurePermissionRuntime`), `db/startup.ts` with `plugin/db.ts`, `router/instrumentation.ts`.

**Test scenarios:**
- Registering two extensions that both claim route option `notification` throws, naming both extension names and the key.
- Gates registered as `final`, `pre`, `post` and `route` run in the order pre, route, post, final, then `beforeLoad`.
- Two `pre` gates run in registration order.
- A `connect` contribution runs once per router and its disconnect runs on router disposal.
- Overlay contributions render by their declared `layer`, whatever order they registered in. The auth lock screen stays above the splash and devtools below it.
- Covers R8a: a route with `biometric: true` or `permissions: ['camera']` throws at construction, naming the option and the `flyck add` command, when the owning package is installed but its extension isn't registered.
- A router with no extensions navigates, loads and renders without any feature code. This is the core-only smoke test.
- Integration: the existing middleware, auth, flags, permissions, notifications-routing and toast suites pass unchanged against contribution-based wiring.
- The import-graph check fails if any file under core directories imports from a feature directory.

**Verification:** the full gate is green, and the import-graph check passes with zero core-to-feature edges.

### U3. Build-time contributions and footer

**Goal:** Bundler plugins from feature packages add footer lines, `Register` keys, type and `/register` imports, injected registration imports, owned option keys, linking contributions and their own options without the core listing them (R7, R8, R8a, R9, R12).

**Requirements:** R7, R8, R8a, R9, R12

**Dependencies:** U1

**Files:**
- Create: `packages/flyck/src/plugin/registry.ts` (the build registry), with test `registry.test.ts`.
- Modify: `packages/flyck/src/plugin/footer.ts` (no hard-coded keys), `plugin/generate.ts` (no direct `flagsFile` or `readI18nEntry` imports), `plugin/index.ts` (no static feature plugins), and `plugin/options.ts`. Only core keys remain there; `auth`, `shortcuts`, `widgets` and `liveActivities` move to their packages' own entries.
- Tests: `packages/flyck/src/plugin/footer.test.ts` and the generator snapshots in `plugin/__snapshots__`.

**Approach:**
1. Add `contributeFooter`, `contributeLinking` (KTD19), `declareOptionKeys` and `injectRegistration(packageName)` to `flyck/plugin`, all keyed by the factory's bundler context (KTD5).
2. Generalise `plugin/db.ts`'s virtual-import injection into `injectRegistration`.
3. Make the footer render core keys, then contributions sorted by package name, so output is stable.
4. Detect duplicate `Register` and option keys from different packages at generation time, and fail the build naming both packages (R8). A repeat from the same package replaces its earlier contribution.
5. Merge linking contributions into the linking plugin's schemes, domains and callbacks.
6. Keep the in-tree feature plugins registering through these calls until their packages are extracted.

Path resolution keeps using the U83 resolver.

**Patterns to follow:** `plugin/db.ts:44-68`.

**Test scenarios:**
- With no feature plugins, the generated footer has only core `Register` keys (router, theme when present) and imports nothing from `@flyck/*`.
- With the notifications and auth contributions, the footer imports their type entries and adds their keys, sorted by package name.
- Two plugins contributing `Register` key `auth` fail generation, naming both packages.
- Calling every factory for `ios` and then for `android` in one process produces each platform's footer once and raises no R8 error.
- A linking contribution's callback scheme appears in the merged linking options and never routes.
- An unknown key in the `flyck/plugin` options still errors, and a feature option placed under `flyck/plugin` errors with a pointer to the feature's own entry.
- Integration: generated snapshots for the basic, platform and slots fixtures differ only in the expected key ordering.

**Verification:** generator tests and snapshots pass; `routeTree.gen.ts` for sync-lab type-checks.

### U4. Move core primitives out of ui and activity

**Goal:** Everything the core needs from `ui` or `activity` lives in `flyck`, so `@flyck/ui` can depend one way on `flyck` (KTD7).

**Requirements:** R3, R6

**Dependencies:** U1

**Files:**
- Move `packages/flyck/src/activity/target.ts` to `packages/flyck/src/navigation/target.ts`, and update its importers: ui toast and action, window, notifications, share, spotlight.
- Move `ui/focusChain`, `ui/action` and the keyboard helpers `native/KeyboardScreen.tsx` uses into `packages/flyck/src/navigation/`.
- Move the toast presenter contract (types, `setToastPresenter`, the queue resolve logic from `ui/toast/resolve`) into `packages/flyck/src/toast/`. The toast UI and overlay stay in ui.
- Tests: move each file's existing tests along with it.

**Approach:** Move code without changing behaviour. Remove `internal.ts`'s import of `ui/base/HostingProbe` by registering the probe through a contribution. After this unit, no `flyck` core file imports from `src/ui/**`.

**Patterns to follow:** existing `setToastPresenter`.

**Test scenarios:**
- Existing toast resolve-precedence tests pass from the new location: built-in defaults, then `__root`, then the nearest route, then the call.
- `router.navigate({ toast })` still enqueues on transition commit.
- `hrefOf` tests pass unchanged.
- The import-graph check shows no core-to-ui edges.

**Verification:** the full gate is green, and the import graph has zero core-to-ui edges.

### U5. Native subscriber protocols and shared helpers

**Goal:** Features hook app lifecycle natively without owning the delegate classes, and shared native helpers become public core API (R13, R14, KTD8).

**Requirements:** R13, R14

**Dependencies:** U1

**Files:**
- Create: `packages/flyck/ios/Subscribers/{FlyckAppDelegateSubscriber,FlyckSceneSubscriber}.swift`, `packages/flyck/android/src/main/java/com/margelo/nitro/flyck/FlyckActivityListener.kt`, and the schema for `packages/flyck/flyck-module.json`.
- Modify: `ios/FlyckAppDelegate.swift`, `ios/FlyckSceneDelegate.swift` and `android/**/FlyckActivity.kt`. The direct feature calls become subscriber dispatch. On iOS, telemetry is dispatched first in launch. Android telemetry start stays with `TelemetryInitProvider` (KTD8).
- Mark as public: `InstallToken`, `HeadlessJs`, `PermissionRequests`, `PrivacyShield`, `LockCover`, `AppLifecycleStore` and `SecureRandom`.
- Setup: `packages/flyck/src/cli/subscribers.ts` (generates `FlyckSubscribers.swift` and `.kt` into the app).
- Tests: `packages/flyck/src/cli/subscribers.test.ts`, plus the native consent shells in `packages/flyck/test/native/` adapted to subscriber-driven start.

**Approach:**
1. Define the protocols with the events the delegates handle today:
   - launch, with an `early` priority (iOS) for crash reporting
   - URL open, user activity, shortcut items
   - APNs token and remote notification, background URL session events
   - BGTask registration
   - scene connect and disconnect, foreground, background
   - Android intents, `onNewIntent`, `onCreate`, `onResume`
2. Keep every in-tree feature's native code working by registering it as a subscriber, still inside one module for now. Extraction units then move each subscriber into its package's module with its `flyck-module.json` entry.

**Execution note:** Start with the telemetry consent native tests in `test/native/` and keep them green throughout. They are the proof for R14.

**Test scenarios:**
- Generated `FlyckSubscribers.swift` lists exactly the subscribers declared in the installed packages' `flyck-module.json`, sorted with `early` priority first.
- An app with no feature packages gets an empty subscriber list and its delegates compile.
- Integration: the telemetry consent native test shows the native SDK starting before the JS bundle loads.
- Integration: deep links, shortcut items, notification taps, silent push and background tasks still reach JS on iOS and Android, through sync-lab's existing harnesses (deep-links, shortcuts, notification-routing, silent-push, background).

**Verification:** sync-lab builds on both platforms with generated subscriber files, and the listed harnesses pass on the iOS Simulator and the Android emulator.

### U6. CLI discovery, cli-kit and `flyck add`

**Goal:** The `flyck` CLI gets commands, setup steps and doctor checks from installed packages, and `flyck add` installs features correctly (R5, R11, R15, R16).

**Requirements:** R5, R11, R15, R16

**Dependencies:** U2, U3, U5

**Files:**
- Create: `packages/flyck/src/cli-kit/{plist,manifest,usageStrings,paths,index}.ts` (moved from `cli/plist.ts`, `cli/usage-strings.ts`, `cli/declared-usage-strings.ts` and `cli/splash.ts` helpers), `packages/flyck/src/cli/{discover,add,order}.ts`.
- Modify: `packages/flyck/src/cli/index.ts` (no static feature commands) and `cli/setup.ts` (ordered by `after`, per KTD16).
- Tests: `packages/flyck/src/cli/{discover,add,order}.test.ts`, plus fixtures under `packages/flyck/src/cli/__fixtures__/`.

**Approach:**
1. Discovery reads the app's direct dependencies for a `flyck` field and imports each CLI module (KTD17).
2. `setup` orders steps by `after` with a topological sort, and errors on cycles.
3. `flyck add <name>`:
   - adds `@flyck/<name>` at `flyck`'s exact version to the app's `dependencies`
   - adds its app.json entry from the package's declared default
   - runs the install
   - runs `flyck setup`, so native subscribers, plists and manifests match (KTD10)
   - For telemetry, it skips the native entry and prints it (R15).
4. `doctor` adds the version-equality and duplicate-`flyck` checks (R16), a check that `@flyck/ui` and `@flyck/style` are direct dependencies, and the subscriber-drift check (KTD10).
5. Core linking setup and `doctor` merge linking contributions from installed packages (KTD19).

While features are still in-tree, their CLI modules register through a temporary in-tree list that each extraction unit removes.

**Patterns to follow:** today's `planX(root, options) => { outputs, notes }` plan/apply model in `cli/setup.ts`.

**Test scenarios:**
- Setup steps declaring activity, notifications (`after: activity`), permissions (`after: notifications`), locales, and biometrics (`after: locales`) run in an order that satisfies every `after`, whatever order the packages were discovered in.
- A cycle between two steps errors, naming both.
- `flyck add notifications` writes `@flyck/notifications` with the same version as `flyck` into the app's dependencies, and adds `@flyck/notifications/plugin` to `bundler.plugins` once, even when run twice.
- `flyck add notifications` leaves the notifications subscriber in the generated `FlyckSubscribers.swift` and `.kt`.
- `doctor` flags a subscriber file that names a package that is no longer installed.
- `flyck add telemetry` adds the dependency, leaves app.json without the native crash entry, and prints the entry.
- `doctor` accepts a URL scheme contributed by an installed package and still flags an unknown one.
- `doctor` flags `@flyck/auth` at a different version than `flyck`, and flags two installed copies of `flyck`.
- A package without a `flyck` field contributes nothing and causes no error.
- Integration: `flyck setup` on sync-lab produces the same Info.plist and AndroidManifest output as before the change.

**Verification:** CLI tests pass, and the setup output on sync-lab matches the pre-change output byte for byte, apart from markers renamed in U1.

### U7. Extract `@flyck/style` and `@flyck/ui`

**Goal:** UI and styling become their own packages that `flyck` ships with (R2, R3, R6).

**Requirements:** R2, R3, R4, R6

**Dependencies:** U2, U3, U4, U5, U6, U20

**Files:**
- `packages/style` (rename only). Move the theme preamble shims (`src/style/index.ts`, `plugin/tailwind.ts`, `plugin/stylex.ts`) to `@flyck/style/plugin/{tailwind,stylex}`. `@flyck/style` reads the theme preamble from `flyck`.
- Create `packages/ui` from `packages/flyck/src/ui/**`, the ui specs (`Controls`, `IosControls`, `AndroidControls`, `ToastOverlay`, `HostingProbe`), `ios/ui/**`, the Android ui sources, and `plugin/ui/**`. Its own `nitro.json` (`FlyckUi`), `nitrogen/generated`, test stubs and `vite.config.ts` copied from `packages/flyck`.
- `packages/ui/package.json` and `packages/style/package.json` declare `flyck` as a `workspace:*` devDependency and peer. `packages/flyck/package.json` does not list them (KTD7). `flyck/plugin` injects their registration.
- Tests: move the ui tests into `packages/ui/src/**`, and `test/types/ui.test-d.ts`, `toast.test-d.ts` and `sheet-search.test-d.ts` as owned.

**Approach:** The extraction template every later unit repeats:
1. Move source, specs, native code, plugin and CLI parts, and tests.
2. Add `package.json` with exports, peer `flyck`, and a `flyck` field.
3. Add `nitro.json` and run nitrogen, then `flyck-module.json`.
4. Move the feature's `register.ts` (U2) into the package as its `/register` export, and its footer, option-key and linking contributions (U3) into its plugin.
5. Delete the temporary in-tree registrations.
6. Update example imports from `flyck/ui` to `@flyck/ui`.
7. Nitro UI features the ui package uses, such as the Android Material look, go through U20's capability checks. They are never assumed.

**Patterns to follow:** the existing `packages/style` shape. `packages/splash` and `packages/turso` show the separate Nitro module shape.

**Test scenarios:**
- A new app with only `flyck` renders `@flyck/ui` controls and toast with no extra app.json entry.
- Toast config in `__root` and on routes still type-checks through `@flyck/ui`'s augmentation (moved toast type test).
- Platform-only ui imports still fail the other platform's build, naming the file. The import guard now targets `@flyck/ui/ios` and `@flyck/ui/android`.
- Integration: sync-lab's ui, ui-hosting, shared-controls, styling and theme harnesses pass.

**Verification:** both packages build and type-check, `turbo run build --dry` reports no cycle, `flyck`'s import graph shows no ui imports, and the listed harnesses pass on iOS and Android.

### U8. Extract forms, share, spotlight, env, tasks and splash

**Goal:** Move the packages that already have no inbound core imports, using the U7 template (R2, R4).

**Requirements:** R2, R4, R10

**Dependencies:** U7

**Files:**
- `packages/forms` from `src/form/**`. Its `form/leave.ts` keeps importing `@flyck/ui` dialogs and reads the locale through the i18n contribution, not by importing i18n.
- `packages/share` from `src/share/**`, `cli/share.ts`, `cli/links.ts` (share part) and the Share spec.
- `packages/spotlight` from `src/spotlight/**` and the SearchIndex spec. Its route option `index` contribution comes from `router/augment.ts:441-470`.
- `packages/env` from `src/env.ts` and `plugin/env/**`. The tsconfig `paths` alias moves to `@flyck/env`.
- `packages/tasks` from `src/tasks/**`, `plugin/tasks.ts`, `cli/tasks.ts`, the BackgroundTasks and Transfers specs, and the native subscribers for BGTask and background URL sessions.
- `packages/splash` (already separate) becomes a feature package with a `flyck` field and `/register` entry. `flyck`'s static launch splash and `splash/latch.ts`'s load-by-name fallback stay in core.
- Tests: each package's moved tests and type tests (`share`, `spotlight`, `env`).

**Approach:** Apply the U7 template to each package. `tasksDirectory` resolution keeps using the U83 resolver.

**Test scenarios:**
- An app without `@flyck/tasks` has no `virtual:flyck/tasks` import in its entry and no BGTask subscriber in `FlyckSubscribers.swift`.
- An app without `@flyck/splash` shows the static launch splash and no intro video, with no error. With it installed, the intro video plays as today.
- Each package's moved suite passes.
- Integration: the route-forms, search-index and background harnesses pass.

**Verification:** the full gate is green, and the core-only smoke test from U2 still passes.

### U9. Extract `@flyck/i18n`

**Goal:** Translation runtime, build plugin and catalog CLI become one package. The core reads translations only through a contribution (R2, R4).

**Requirements:** R2, R4, R10

**Dependencies:** U7

**Files:**
- `packages/i18n` from `src/i18n/**`, `plugin/i18n/**`, `cli/i18n.ts`, `cli/locales.ts` and the RouterLocale spec. It owns the formatjs, `use-intl`, `gettext-parser`, `magic-string` and `@noble/hashes` dependencies.
- Modify `packages/flyck/src/native/{OutletStack,navigators,headerSearch,screenOptions}.tsx` and `splash/firstLoad.ts` to get `t` and the locale through an i18n contribution. The `{ t }` argument of tab, screen and screenOptions functions comes from the contribution. Without i18n it is an identity translator.
- Tests: the moved i18n tests, `test/types/i18n.test-d.ts`, and the intl polyfill test alias.

**Approach:** Apply the U7 template. The extractor's binding roots (`useT`, the `{ t }` option-function argument) keep working because their import path moves to `@flyck/i18n` and `flyck`'s option-function types read `t`'s type from the i18n `Register` key.

**Test scenarios:**
- Without `@flyck/i18n`, a tab title function receiving `{ t }` gets a passthrough that returns the literal, and the type of `t` is the passthrough's.
- With i18n, production builds rewrite `t('…')` to id lookups exactly as before. The existing rewrite snapshot passes.
- The locale switches in place without a reload. Existing runtime test.
- Integration: the intl harness passes, and the splash first load still waits for the locale.

**Verification:** the full gate is green, and the `flyck` package has no formatjs or gettext dependency.

### U10. Extract activity, notifications and permissions

**Goal:** Move the three packages that share setup order and native permission plumbing, keeping their setup order and shared native helpers (R2, R11, R13).

**Requirements:** R2, R10, R11, R13

**Dependencies:** U7

**Files:**
- `packages/activity` from `src/activity/**` (minus `target.ts`, moved in U4), `plugin/activity.ts`, `plugin/shortcuts.ts`, `cli/activity.ts`, `cli/shortcuts.ts` and the RouterActivity spec. Options `shortcuts`, `widgets` and `liveActivities` move to `@flyck/activity/plugin`.
- `packages/notifications` from `src/notifications/**`, `plugin/notifications.ts`, `cli/notifications.ts`, the Notifications spec, the FCM service, `NitroRouterPush.kt` (renamed in U1) and the notification subscribers.
- `packages/permissions` from `src/permissions/**`, `plugin/permissions.ts`, `cli/permissions.ts` and the Permissions spec. Its `api.ts` reaches notifications permission through the shared core `PermissionRequests` (KTD8), not by importing notifications.
- Tests: moved suites and type tests (`activity`, `notifications`, `permissions`).

**Approach:** Apply the U7 template. Setup steps declare `after` (KTD16). The permission gate registers in phase `final` (KTD6), and the permission component through a contribution (U2).

**Test scenarios:**
- Covers R11: with all three installed, setup writes POST_NOTIFICATIONS once, owned by whichever step writes it first, as today.
- A route with `permissions: ['camera']` and no `@flyck/permissions` installed fails type-checking on the unknown option.
- Notification taps on a cold start still wait for the router through the deep-link buffer.
- Integration: the notifications, notification-routing, silent-push, permissions and shortcuts harnesses pass on both platforms.

**Verification:** the full gate is green, and setup output on sync-lab is unchanged.

### U11. Extract `@flyck/auth`

**Goal:** Auth, adapters, secure storage and biometrics become one package that contributes `context.auth`, the lock gate and the lock overlay (R2, R6).

**Requirements:** R2, R4, R10, R11

**Dependencies:** U10

**Files:**
- `packages/auth` from `src/auth/**` (including the `workos`, `better-auth` and `oidc` subpaths), `plugin/auth` options, `cli/biometrics.ts`, and the AuthNative spec.
- It uses the core `SecureRandom` and `PrivacyShield`/`LockCover` helpers (KTD8).
- It owns the `@oslojs/*` and `@noble/hashes` dependencies, with an optional peer on `better-auth`.
- Exports `@flyck/auth/testing` (`mockBiometrics`, per KTD14).
- Modify `packages/flyck/src/router/createRouter.ts`: the `#incomingHref` auth-callback handling becomes a linking contribution with both claiming and non-claiming checks (KTD19). `linkingWithAuth` moves from `cli/setup.ts` and `cli/index.ts` into the package's linking contribution.
- Tests: moved auth suites and `test/types/auth.test-d.ts`.

**Approach:** Apply the U7 template.
- The lock overlay registers above the splash, and the biometric gate in phase `post`.
- `RootAuth` typing comes from the auth `Register` key.
- The auth session is exposed through the core contribution that flags and purchases read (KTD15).
- The login callback URL still never routes from the first launch, because the link-claim contribution runs before routing.

**Test scenarios:**
- `context.auth.user` is typed from the adapter's `User` when auth is installed. Without auth, `context.auth` doesn't exist on the type.
- The OIDC callback URL is claimed and never routed, including on cold start.
- `resolveIncomingUrl` for a push tap refuses a callback URL without consuming the pending sign-in.
- `flyck setup` writes the auth callback scheme through the linking contribution, and `doctor` doesn't flag it.
- The biometric lock covers the app switcher snapshot and blocks navigation until unlock.
- Integration: the auth, auth-adapters, auth-native and biometric harnesses pass on both platforms.

**Verification:** the full gate is green; `flyck` has no `@oslojs` or `better-auth` reference.

### U12. Extract flags and purchases

**Goal:** Move the two packages that read auth state, without depending on `@flyck/auth` (KTD15).

**Requirements:** R2, R4, R10

**Dependencies:** U11

**Files:**
- `packages/flags` from `src/flags/**` and `plugin/flags.ts`. `flagsEntry` keeps using the U83 resolver. Optional peer on `nitro-mmkv`.
- `packages/purchases` from `src/purchases/**`, the Purchases spec and the billing Gradle dependency.
- Tests: moved suites and type tests (`flags`, `purchases`).

**Approach:** Apply the U7 template. The flags gate registers in phase `pre`, and variant unwrapping (`ownOptions` in `compose.ts`) becomes part of the flags contribution. Purchases' `requireAuth` usage becomes the core session contribution.

**Test scenarios:**
- With flags installed and auth not, flags evaluate with no user and the gate still runs before route middleware.
- A route `variant` keeps resolving options from the active variant.
- Purchases' entitlement checks work with and without auth installed, using the anonymous app account when auth is absent.
- Integration: the flags-lab and paywall routes in sync-lab behave as before (existing harness coverage for purchases), and an Android build without `@flyck/purchases` has no billing dependency.

**Verification:** the full gate is green, and an app's Gradle dependencies change only when purchases is installed.

### U13. Extract `@flyck/telemetry`

**Goal:** Telemetry becomes a package whose native crash reporting still starts before the bundle, and which no longer forms a cycle with devtools (R14, R15, KTD13).

**Requirements:** R2, R4, R14, R15

**Dependencies:** U11

**Files:**
- `packages/telemetry` from `src/telemetry/**` (including `sentry` and `posthog`), `plugin/telemetry.ts`, `cli/telemetry.ts`, `cli/sourcemaps.ts`, the RouterTelemetry spec, `TelemetrySentry`, `TelemetryInitProvider.kt`, the proguard rules, and `test/native/telemetry-*`.
- It owns `@sentry/core` and `@jridgewell/remapping`.
- Modify: `packages/flyck/src/router/instrumentation.ts` becomes the shared event bus (KTD13).
- Tests: moved suites and type tests.

**Approach:** Apply the U7 template.
- On iOS, the native subscriber registers at `early` launch priority. On Android, `TelemetryInitProvider` moves into the package and its setup step writes it into the manifest (KTD8).
- Telemetry reads auth, flags and purchases events from the instrumentation bus instead of importing those packages.
- Sourcemap retention comes from the `nitro-ui-bundler` patch. #927 does not cover it, so it stays a small patch and an upstream candidate (KTD21, U23). The package's docs name the minimum Nitro UI version.
- Native-dispatched errors need the `nitro-core` global error observer. Until that lands upstream, telemetry skips them (U20).

**Execution note:** Keep the native consent tests running from the start. They are R14's proof.

**Test scenarios:**
- Covers R14: the consent native tests show Sentry started before bundle load in a release build, on iOS through the subscriber and on Android through the provider, including a headless Android launch.
- With consent off, nothing leaves the device and queued events stay queued (existing behaviour).
- Covers R15: `flyck add telemetry` leaves the native app.json entry out.
- Telemetry receives auth sign-in, flag exposure and purchase events through the bus when those packages are installed, and receives none of them otherwise without erroring.
- Integration: the telemetry harness passes, and a symbolicated release error still resolves to source.

**Verification:** the full gate is green, the native consent tests pass, and `flyck` has no Sentry dependency.

### U14. Extract `@flyck/db` with the narrowed API

**Goal:** Database support becomes one package with Flyck's own small API, absorbing the Turso native module (R18).

**Requirements:** R2, R4, R18

**Dependencies:** U7

**Files:**
- `packages/db` from `src/db/**`, `plugin/db.ts` and `packages/turso/**` (merged in; the native module is renamed `FlyckDb`). It owns `@tanstack/db`, `@tanstack/db-sqlite-persistence-core`, `drizzle-orm` and `@standard-schema/spec`, with an optional peer on `nitro-mmkv`.
- Create: `packages/db/src/database.ts`, the R18 `Database` type and its Turso-backed implementation.
- Modify: `packages/db/src/drizzle.ts`, `collections.ts` and `turso.ts`, so the Drizzle driver and TanStack DB `SQLiteDriver` use the `Database` API. Remove the exports of the Turso client types.
- Tests: moved db suites, `turso-http.test.ts` moved to the new transport, plus a new `packages/db/src/database.test.ts`.
- `DurableStore` stays in core `state` (KTD8).

**Approach:**
1. Define `Database` with the R18 operations and sync status.
2. Implement it over the current C++ Turso binding.
3. Rewire Drizzle to `sqlite-proxy` or a minimal driver on top of it, whichever keeps Drizzle 1.0 RC behaviour with less code.
4. Keep `tursoCollectionOptions` and `mmkvCollectionOptions` signatures stable for apps.
5. Record in the package README that the Rust driver will replace the binding behind this same API.

**Test scenarios:**
- `Database.transaction` commits on success and rolls back when the callback throws.
- `query` returns positional and named rows identical to today's Drizzle results for the existing schema fixtures.
- With no sync configured, the database makes no network requests.
- `push` before `pull` ordering and sync status reporting match the existing optional-sync tests.
- The public type surface of `@flyck/db` contains no `@tursodatabase` types. Checked with a type test.
- Integration: the database, sync and offline harnesses pass on both platforms.

**Verification:** the full gate is green, the harnesses pass, and the `flyck` package has no database dependencies.

### U15. Extract devtools and testing

**Goal:** Move the two packages that touch everything, after the others exist (KTD13, KTD14).

**Requirements:** R2, R4, R10

**Dependencies:** U8, U9, U10, U11, U12, U13, U14

**Files:**
- `packages/devtools` from `src/devtools/**`, `plugin/devtools/**` (with its panel tsconfig) and the `devtools-panel` export. It owns `@tanstack/devtools` and reads state through instrumentation and contributions.
- `packages/testing` from `src/testing/**`. The feature mocks move to each package's `/testing` subpath (KTD14). It keeps the harness core and an optional peer on `nitro-ui-harness`.
- Modify `packages/flyck/src/native/OutletStack.tsx`: the devtools client and relaunch hooks become contributions.
- Tests: moved suites, and `test/types/register.test-d.ts` and `route-api.test-d.ts` re-homed to a cross-package type test package (see U18).

**Approach:** Apply the U7 template. Devtools panels for features register through each feature's extension, so an app's panel shows only installed features.

**Test scenarios:**
- The devtools panel lists only installed features' panels.
- `simulateDeepLink` from `@flyck/testing` works with no feature packages installed.
- A test that renders the app's route tree through `@flyck/testing` enforces an installed feature's gate, such as a flags gate, without any extra imports.
- `mockBiometrics` imported from `@flyck/auth/testing` drives the biometric gate in a unit test.
- Integration: the testing harness passes.

**Verification:** the full gate is green, and the final import graph of `flyck` has zero edges to any `@flyck/*` package except the declared `@flyck/ui` and `@flyck/style` dependencies.

### U16. Examples and docs on `@flyck/*`

**Goal:** Every example and docs page uses the split packages, and the docs explain adding features (R5, R17).

**Requirements:** R5, R17

**Dependencies:** U15

**Files:**
- `packages/examples/{sync-lab,settings,chat,kitchen-sink}/**`: dependencies, app.json entries via `flyck add`, imports, and regenerated subscriber files.
- `apps/docs/**`:
  - install and getting-started pages for `flyck`
  - one page per `@flyck/*` package with its `flyck add` command and app.json entry
  - an "Adding features" guide
  - a Nitro UI compatibility page: the capability table (KTD22), the minimum Nitro UI version per feature, and links to the upstream PRs

**Approach:** Run `flyck add` for each feature each example uses, so the examples prove the command. Docs follow the existing Fumadocs structure from the docs branch.

**Test scenarios:**
- Each example installs, builds and passes its tests using only `flyck add`-written dependencies.
- Each docs page's install snippet names a package that exists in the workspace (a docs lint check).

**Verification:** all four examples build on iOS and Android, sync-lab's full harness passes, and the docs build passes.

### U17. `create-flyck` starter

**Goal:** `bun create flyck` creates a working app with only `flyck` installed (R1, R3).

**Requirements:** R1, R3, R5

**Dependencies:** U6, U7

**Files:**
- Create `packages/create-flyck/**`: the template app with a `__root`, one route, `src/router.tsx`, and an app.json with only `flyck/plugin`.
- The template's tsconfig sets the `@/*` alias and `moduleSuffixes`.
- Tests: `packages/create-flyck/src/create.test.ts`.

**Approach:** Copy the template, set the app name, and run `flyck setup`. Options for features print the matching `flyck add` command instead of adding packages.

**Test scenarios:**
- A generated app's `package.json` has `flyck`, `@flyck/ui` and `@flyck/style` as direct dependencies and no other `@flyck/*` package.
- The generated app type-checks and its route tree generates.
- Integration: the generated app builds for the iOS Simulator.

**Verification:** a freshly created app builds and opens its first route on the iOS Simulator.

### U18. Lockstep versioning, packing and the minimal-app check

**Goal:** The workspace can produce publishable tarballs for every package on one version number, and CI proves the Objective (R4, R19).

**Requirements:** R4, R8, R19

**Dependencies:** U16, U17

**Files:**
- Create:
  - `.changeset/config.json`: one `fixed` group `["flyck", "@flyck/*", "create-flyck"]`, `pre` mode with tag `alpha`
  - `.github/workflows/{ci,release}.yml`
  - `scripts/pack-all.ts`: `bun pm pack` per package, then rewrites and verifies `workspace:` ranges in dependencies and peers, and adds `@flyck/ui` and `@flyck/style` at the shared version to the packed `flyck`'s `dependencies` (KTD7)
  - `packages/type-tests/**`: the cross-package type test covering every package's augmentation together, so R8 collisions and header drift fail CI
- Modify: each package's `package.json` (`publishConfig`, `files`, `repository` pointing at `ImRLopezAG/flyck`, provenance).
- Tests: `scripts/pack-all.test.ts` and the minimal-app check in `.github/workflows/ci.yml`.

**Approach:**
1. CI runs the full gate, the cross-package type test, and the minimal-app check: create an app with `create-flyck`, then assert its install tree has no feature dependencies and its iOS build links no feature Nitro modules.
2. The release workflow publishes the packed tarballs with `npm publish --provenance --tag alpha` (KTD12). It stays disabled until U19.

**Test scenarios:**
- Packed tarballs contain no `workspace:` ranges in `dependencies`, `peerDependencies` or `optionalDependencies`, and each `@flyck/*` peer on `flyck` names the shared version.
- Covers R3: the packed `flyck` lists `@flyck/ui` and `@flyck/style` at the shared version in `dependencies`.
- Bumping one package through a changeset bumps every package in the fixed group.
- Covers R4: the minimal app's lockfile contains none of `@sentry/core`, `drizzle-orm`, `@tanstack/db`, `use-intl`, `gettext-parser`, `@oslojs/crypto` or `@tanstack/react-form`.
- Covers R8: the type-tests package fails when two fixture packages augment the same route option with different types.
- Covers R21: no packed tarball lists a `patches/` path, a `patchedDependencies` entry or a forked nitro-ui package, and the minimal app builds on a clean stock Nitro UI install without `patches/`.

**Verification:** `scripts/pack-all.ts` produces one tarball per package with verified ranges, and CI passes locally under `act` or an equivalent dry run.

### U19. History rewrite, remote and first alpha publish

**Goal:** The repository goes public on `ImRLopezAG/flyck` with correct authorship, and the first alpha is published (R19, R20).

**Requirements:** R19, R20

**Dependencies:** U18, U20, the user's explicit go-ahead, and the npm trusted-publishing Open Question resolved

**Files:** repository history; remote configuration; npm packages.

**Approach:**
Every step stays gated on the user's go-ahead in conversation.

1. Confirm no worktree or thread holds unmerged work.
2. **Rewrite history.** Rewrite the branches and tags that will be pushed so that `the previous work address`, as author and as committer, becomes `Angel Lopez <angelg00lopez@gmail.com>`. On 2026-12-06 that address authored 294 commits from before the repo-local email was set on 2026-12-05. Leave `refs/t3/*` alone: T3's checkpoint commits (author `t3code@users.noreply.github.com`) live only there and are never pushed.
3. **Verify before any push.** `git log --branches --tags --format='%ae%n%ce' | sort -u` must print only `angelg00lopez@gmail.com`. If it prints anything else, stop.
4. **Switch the `gh` account.** Run `gh auth switch -u ImRLopezAG` first, because ImRLopezAI is the active account on this machine. Confirm with `gh auth status`. The repo's `credential.https://github.com.username` setting also pins ImRLopezAG for git over HTTPS.
5. **Create `ImRLopezAG/flyck`, then push only named refs:** the explicit branches and tags, for example `git push origin refactor/flyck-split:main` and `git push origin <tag>…`. Never push `--mirror`, `--all` or `--tags` in a way that could include `refs/t3/*`.

**Identity guard, already in place:**
- The Flyck identity is set only in the repo-local config, `~/dev/nitro-router/.git/config`, which the linked worktrees share. The global `~/.gitconfig` keeps the work email for other repos and is never changed.
- Hooks installed by `scripts/install-git-hooks.sh` (`pre-commit` and `pre-merge-commit`, from `scripts/git-hooks/check-identity`) reject any commit or merge whose author or committer isn't `angelg00lopez@gmail.com`. T3 checkpoints are made with `git commit-tree`, which runs no hooks, so they're unaffected.
- A separate clone runs `git config --local user.name "Angel Lopez"`, then `git config --local user.email angelg00lopez@gmail.com`, then the install script.
6. Bootstrap the package names. npm only lets trusted publishing be configured on a package that already exists, and only `flyck` exists today. From the maintainer's machine, publish a placeholder for each new `@flyck/*` name and `create-flyck`, using a short-lived granular token that is revoked right after.
7. The user configures trusted publishing for each package, and sets each to disallow token publishing.
8. Enable the release workflow and publish `alpha` through OIDC. That replaces the placeholders, including `flyck@0.0.1`. No npm token is ever stored in repository secrets.

**Test expectation:** none -- this is a release operation. Verification is by observation.

**Verification:**
- `git log --branches --tags --format='%ae%n%ce' | sort -u` shows only angelg00lopez@gmail.com. `--all` would include T3's `refs/t3/*` checkpoints, which are never pushed.
- The remote holds only the branches and tags pushed by name, with no `refs/t3/*`.
- The repository is owned by ImRLopezAG.
- `npm view flyck dist-tags` shows the alpha.
- Every `@flyck/*` package exists at the same version.
- A fresh app on stock Nitro UI from npm installs the alpha and runs. Gated features warn and do nothing (R21, R22).

### U20. Capability gating for Nitro UI features

**Goal:** Flyck keeps its full API and works on stock Nitro UI. A feature the installed Nitro UI can't support warns in dev and does nothing (R21, R22, KTD22).

**Requirements:** R21, R22

**Dependencies:** U2, U3

**Files:**
- Create: `packages/flyck/src/capabilities/{define,detect,warn,index}.ts`, with tests `detect.test.ts` and `warn.test.ts`.
- Modify the call sites of each gated feature: `native/{headerSearch,screenOptions,OutletStack,navigators}.tsx`, the `statusBar` and orientation options, `usePreventRemove`, the Reduce Motion fade, and the Android Material look hooks.
- Create the capability table data in one file (`capabilities/table.ts`): feature, probe, minimum Nitro UI version, upstream PR link.

**Approach:**
1. `defineCapability({ id, probe, minVersion, pr })` registers a requirement. Detection tries the probe first (native module or spec present), then the installed `nitro-ui-*` version range.
2. Each gated Flyck feature asks the registry before using Nitro UI support. When unsupported it skips the native call and logs once per feature, in dev only: "`headerSearch` needs nitro-ui >= x.y (<PR link>)".
3. Gated features, from the patch disposition table: header search bar, bar items and toolbar, per-screen status bar and orientation, `usePreventRemove` native blocking, the Reduce Motion fade, the Android Material look, Android background JS, native-dispatched error capture (optional), and typed sheet, transition and back-swipe options until upstream's versions land.
4. Gating registers through the extension registry (U2), so it stays fail-closed. Protecting options (`biometric`, `permissions`) are not gated, and R8a is unchanged.
5. The table feeds the compatibility docs page (U16) and `flyck doctor` (U6) reports unsupported features for the installed Nitro UI.

**Patterns to follow:** the R8a construction error in `middleware/compose.ts`, and the `defineExtension` registration in U2.

**Test scenarios:**
- With a Nitro UI that lacks the probe, `headerSearch` logs one dev warning naming the version and the PR link, and renders the screen without a search bar. It doesn't throw.
- With a Nitro UI that has the probe, the same call reaches the native API and logs nothing.
- The warning logs once per feature, not once per render, and never in a production build.
- An unsupported `usePreventRemove` native block doesn't break navigation. The route still pops.
- A route using `biometric: true` still fails closed under R8a when its extension isn't registered, whatever the Nitro UI version.
- `flyck doctor` lists each unsupported feature with its minimum version.
- Integration: sync-lab on stock Nitro UI 0.3.0 without `patches/` boots and navigates, with gated features warning.

**Verification:** the full gate is green, sync-lab boots on a stock Nitro UI install on iOS and Android, and the capability table covers every row of the patch disposition table that is gated.

### U21. Upstream contributions, one PR per patch area

**Goal:** Each patch area that needs upstreaming has a draft PR ready for the user's review (R21, KTD23).

**Requirements:** R21

**Dependencies:** U20, and the user's explicit go-ahead before any PR is opened

**Files:** `docs/upstream-prs/<area>.md` (title, body, diff summary, test evidence and the branch name for each draft). The code lives on branches in a clone of the upstream repository, not in this repo.

**Approach:**
1. Cover these areas from the patch disposition table, one PR each:
   - `nitro-ui-navigation` bug fixes (one PR per fix: spurious iOS pops, closing sheets when a stack is removed, the Android tab-pop crash, predictive back, the tab accessibility label)
   - header search bar
   - bar items and toolbar
   - per-screen status bar and orientation
   - `usePreventRemove` native blocking
   - the Reduce Motion fade
   - the Android Material look
   - `nitro-ui-renderer`: `keyboardDismissMode`, Material dynamic colour, safe-area changes
   - `nitro-ui-runtime`: Android headless JS, rebased onto upstream's loading (#989)
   - `nitro-ui-dev`: saved-bundle fsync and empty-bundle rejection
   - `nitro-core` global error observer, to `margelo/nitro` (optional)
2. Before each draft, check `docs/upstream-watch.md` for overlapping PRs. Rebase onto or adopt them instead of duplicating.
3. Prepare each as a draft for the user's review. Don't open anything.
4. When the user gives the go-ahead for a PR, run `gh auth switch -u ImRLopezAG` first, open it as a draft, then add its row to the watch list.
5. When a PR merges and ships, flip the matching capability's minimum version (U20) and delete the matching patch (KTD21).

**Execution note:** Like U19, this is gated on the user. A recipe in a delegated task isn't a go-ahead.

**Test expectation:** none for the plan repo. Each draft carries its own test evidence from the upstream repo's suite and a device run.

**Verification:** every row of the patch disposition table marked "Upstream PR" has a draft in `docs/upstream-prs/`, or an entry saying why it was dropped. No PR exists on a `margelo` repository without a recorded go-ahead.

### U22. Upstream watch list

**Goal:** One maintained table maps open nitro-ui PRs to Flyck units, and overlapping work is gated on it (R23, KTD25).

**Requirements:** R23

**Dependencies:** none

**Files:** `docs/upstream-watch.md` (created with this plan's update with its initial table).

**Approach:**
1. Recheck the table at the start of every wave and on every Nitro UI release. Confirm each row's detail on the first recheck.
2. Before building linking, platform resolution, keyboard or sheets work, check these rows:
   - #1188 (Linking; it touches the same iOS app and scene delegates as our delegate chain, U5)
   - #1154 (platform files via `resolve.extensions`, which also covers tsconfig aliases; U3 and R12)
   - #1184, #1118, #1183 and #1181 (keyboard; U4)
   - #976–#979 (sheets)
3. Also watch #1018 (share sheet), #1030 (`ErrorUtils`), #1101 (OTA) and #1199/#1169 (env).
4. Each row has an action: adopt, rebase onto, gate on, or watch. A "gate on" row blocks the overlapping Flyck work until the PR merges or closes, or the user decides otherwise.

**Test expectation:** none -- this is a maintained doc.

**Verification:** `docs/upstream-watch.md` exists with PR, what it does, overlapping unit or area, and action for each PR above, and each wave's start records a recheck date.

---

### U23. Move to Nitro UI 0.4.0

**Goal:** Flyck builds and runs on stock Nitro UI 0.4.0 from npm before the contribution points are built, so every later wave targets the version Flyck ships on (R21–R23, KTD20–KTD22). User-directed, 2026-12-06, after the U22 recheck found 0.4.0 on npm.

**Dependencies:** U1

**Files:** every `nitro-ui-*` dependency in the root and example `package.json` files, `bun.lock`, `patches/**`, the examples' native projects where 0.4.0 changes the template, `docs/upstream-watch.md`.

**Approach:**
1. Bump every Nitro UI package to 0.4.0 in one step, and read its changelog and the diff from v0.3.0 for breaking changes.
2. Delete the `nitro-ui-bundler`, `-cli` and `-harness` patches that #927 replaces, after checking 0.4.0 covers each change they carry. Anything not covered becomes a smaller patch and a U21 candidate.
3. Rebase the `nitro-ui-runtime` patch onto #989's loading change, and re-create every other patch (navigation, renderer, dev, nitro-core) against 0.4.0 through `bun patch`, never by hand. Drop any hunk 0.4.0 already contains.
4. Update the Patch Disposition table and the watch list with what was deleted, shrunk or kept.

**Test scenarios:**
- The full gate is green.
- sync-lab builds and runs its harness on iOS and Android with counts at least matching the 0.3.0 base. Kitchen-sink's push, back, tabs and dark-mode cold start behave as before on Android.
- `flyck setup` and the bundler plugins load from `app.json` the 0.4.0 way.

**Verification:** the full gate; native builds and harness runs on both platforms; every patch either deleted with the upstream change named, or re-created against 0.4.0.

**Result (2026-12-06):** merged into `refactor/flyck-split` at `d8bee94e`. The gate passes (1,150 router tests). The Fable critic found no UI regression on either platform. The gpt-6-astra review found no blocker or major.
- **Patches, 6 left:**
  - cli and harness deleted;
  - bundler shrunk to Release sourcemap retention, which #927 lacks;
  - runtime rebased onto #989;
  - renderer re-created next to `onScroll`;
  - navigation, dev and nitro-core unchanged.
- **The examples enable ProMotion,** as the 0.4.0 template does; create-flyck should match.
- `androidEnableHardwareBitmap` stays opt-in until upstream #1216 lands.
- **Follow-ups:**
  - Rerun the two Android harness tests that need the network: the background download and the telemetry blur. The emulator's DNS was broken, so 182/187 is not yet proven equal to the 183/187 base.
  - Strikethrough is applied only in the UILabel path, so `iosRenderer="core-text"` with `strikethrough` draws no strike. Support it or document the limit.
  - The bundler patch writes sourcemaps beside the requested output. A non-Static-Hermes release build aimed into app assets could package them, so the maps need their own artifact directory. This predates U23.
  - The scheme-switch hold is about 1.5× longer on 0.4.0 (median about 200 ms, against 135 ms), and its 500 ms cap is soft.
  - The status bar icons lag about 500 ms after switching to dark.
  - Not verified: the iOS splash, a headless launch with no Activity, predictive-back cancel, iOS tabs in dark, and exact nitrogen reproducibility.


### U24. App icons generated by setup

**Goal:** `flyck setup` generates every app's iOS and Android icons from `app.json`, so no app shows the iOS blank-grid placeholder or the default Android launcher icon (R24, KTD20). User-approved on 2026-12-06 and relayed from the design thread.

**Requirements:** R24, R21

**Dependencies:** U1, U23. It doesn't block any wave and runs in a free builder slot from wave 2. It belongs in this plan, not the alpha plan, because the rename had already moved the CLI to `packages/flyck`.

**Problem:**
- Every example app shows the iOS placeholder icon and the default Android launcher icon.
- Nitro UI has no icon config: its `app.json` has no `icon` field, and its own example got an icon only by hand (margelo/nitro-ui#1243 commits an `AppIcon.appiconset` and adaptive XML).
- None of the 7 examples has icon files, and kitchen-sink's `AndroidManifest.xml` has no `android:icon`.
- Android Live Updates already failed once when the app declared no `android:icon`.

**Files:**
- `packages/flyck/src/cli/icon.ts` and `icon.test.ts`, with a fixture app like `splash.test.ts`.
- `plugin/options.ts`: the `icon` and `notifications.icon` keys, additive.
- `cli/setup.ts` and `cli/doctor.ts`.
- The Android notification and Live Updates small-icon lookup.
- Each example's `assets/icon.svg`, the generated PNGs, and the native folders.
- The `apps/docs` "App icons" page.
- A learning in `docs/solutions/` on the missing app icon for Live Updates.

**Approach** (follows `cli/splash.ts` and `cli/material.ts`; writes only into the app's own native folders, never into Nitro UI packages):
1. **Config,** Expo-style, in the plugin entry:
   ```json
   "icon": {
     "image": "./assets/icon.png",
     "ios": { "dark": "…", "tinted": "…" },
     "android": { "foreground": "…", "background": "#hex" | "./bg.png", "monochrome": "…" }
   }
   ```
   `image` fills every slot that isn't given.
2. **iOS:**
   - `Assets.xcassets/AppIcon.appiconset` with one 1024 px universal PNG, the Xcode 14+ single size;
   - iOS 18 dark and tinted appearances in `Contents.json`;
   - `ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon` in the project.
   - An Icon Composer `.icon` bundle (iOS 26 Liquid Glass) is noted as later work, not built.
3. **Android:**
   - an adaptive icon: `mipmap-anydpi-v26/ic_launcher.xml` and `ic_launcher_round.xml`, with a foreground, a background (a colour resource or an image) and a monochrome layer for Android 13 themed icons;
   - with `minSdk` 26, no legacy density PNGs: one foreground of at least 432 px in `mipmap-xxxhdpi`, which the system downsamples;
   - `android:icon` and `android:roundIcon` set on `<application>`.
4. **Notification small icon:** `notifications.icon` is a white or alpha-only image, used for Android notifications and Live Updates instead of the launcher icon. Write the Live Updates icon learning.
5. **Validation, with no new dependency and no resizing:**
   - read PNG dimensions from the header;
   - fail clearly on a wrong size: iOS must be 1024×1024, and the Android foreground square and at least 432×432;
   - fail on alpha in the iOS icon.
   - Setup is idempotent, and removes the generated files when an option is removed.
6. **Doctor:** warn when an app has no icon configured.
7. **Examples:** all 7 apps get a simple, distinct icon, with the SVG source checked in plus the generated PNGs.

**Test scenarios:**
- **Generation:**
  - `image` alone fills every slot;
  - per-platform overrides win;
  - a colour background versus an image background;
  - the monochrome layer.
- **Validation:**
  - a wrong-size iOS icon fails, naming the file and the size;
  - alpha in the iOS icon fails;
  - a non-square or too-small Android foreground fails.
- **Lifecycle:**
  - a second run writes nothing;
  - removing `ios.dark` or `android.monochrome` removes their generated files;
  - removing `icon` removes the whole set and the manifest attributes;
  - `doctor` warns with no icon.
- **On devices,** through the device tools:
  - the iOS simulator: the home screen, and the dark and tinted appearances;
  - the Android emulator: the home screen, a themed icon on Android 13+, and a notification and a Live Update showing the small icon.

**Verification:** the full gate; the device checks above for each example; then a code and security review. The security review covers path handling for the configured image paths, which must stay inside the app root.

## Verification Contract

| Gate | Command or check | When |
|---|---|---|
| Build | `bun run build` (turbo, all packages) | every unit |
| Typecheck | `bun run typecheck` | every unit |
| Unit and type tests | `bun run test` (vite-plus `vp test run` per package) | every unit |
| Lint and format | `vp lint` and `vp fmt --check` at the root | every unit |
| Import graph | the U2 check: no core directory or `flyck` file imports a feature package | U2 onward |
| Codegen | `nitrogen` per package with a `nitro.json`; generated output committed | units touching specs |
| Native builds | sync-lab iOS Simulator and Android emulator builds | every unit from U1 |
| Device harness | `nitro-ui test --platform ios` in sync-lab (and Android where the harness supports it), covering the harnesses each unit lists | every extraction unit |
| Setup output | `flyck setup` on sync-lab matches the previous output, apart from intentional renames | U1, U5, U6, U10 |
| Cross-package types | `packages/type-tests` | U18 onward |
| Minimal app | the `create-flyck` app installs no feature dependencies and links no feature modules | U17, U18 |
| Upstream watch | recheck `docs/upstream-watch.md` and record the date | every wave start, every Nitro UI release |
| Stock Nitro UI | sync-lab and the minimal app build and boot on stock Nitro UI without `patches/`, gated features warn | U20, U18 |
| Review | code, implementation and security review per wave (the alpha plan's reviewer setup) | every wave |

Device work uses T3's device tools as the alpha plan does.

## Definition of Done

- U1–U18, U20 and U22 are merged into `refactor/flyck-split`, with every gate green at each wave boundary.
- The published `flyck` declares no dependency on any feature package other than `@flyck/ui` and `@flyck/style`, the workspace `flyck` declares none, and its source imports none (R6).
- Every existing unit, type and device harness test passes, with changes limited to import paths and package names (R10).
- The minimal-app check passes (R4).
- Published packages work on stock Nitro UI. There is no nitro-ui fork, no CLI-applied patch, and no published dependency on `patches/` (R21). Gated features warn and do nothing (R22).
- `docs/upstream-watch.md` is current as of the last wave start (R23).
- Every patch area has a recorded fate and, where it is an upstream PR, a draft (U21).
- No `nitro-router`, `NitroRouter` or `nitrorouter` remains outside the R17 exemptions.
- Temporary in-tree registration lists, compatibility re-exports and abandoned attempts are removed.
- U20 and U22 are done. U21 drafts are ready, and none is opened without the user's go-ahead.
- U19 happens only after the user's go-ahead, and its verification checks hold.

## Risks & Dependencies

| Risk | Mitigation |
|---|---|
| Wave-by-wave extraction leaves temporary in-tree registration lists that outlive their unit | Each extraction unit's Definition of Done deletes its entries. The U2 import-graph check fails while any remain. |
| Build registry splits when two `flyck` copies load in one bundler process, or double-counts across platform engines (KTD5) | Registry keyed by bundler context, with same-package repeats replacing; `doctor` duplicate check (U6); `flyck` declared once at the app root by `flyck add` and `create-flyck` |
| Subscriber dispatch reorders native launch work and delays crash reporting | iOS telemetry at `early` priority; Android keeps `TelemetryInitProvider`; the native consent tests run from U5 onward |
| A protecting route option loads unprotected because its package is installed but not enabled | R8a fail-closed construction error (U2) |
| `bun install` reformats committed nitrogen output in every new package | Known issue (`docs/solutions/developer-experience/bun-patch-loses-edits-and-reformats-nitrogen-output.md`). Regenerate and commit per package in the same unit. |
| A running dev server keeps old plugin code across package moves | Known issue (`docs/solutions/developer-experience/` stale dev server note). Restart dev servers at each wave boundary. |
| Swift `internal` helpers become unreachable across new SwiftPM modules | U5 makes the shared helpers public before any native extraction |
| Nitro UI patches can't ship with published packages | No fork, no shipped patch (R21). Each patch area is upstreamed (U21) or capability-gated (U20), per the patch disposition table. |
| Upstream PRs never merge or ship, so gated features stay off | Gating keeps apps working on stock Nitro UI. The compatibility docs page names each missing feature. The user decides per area whether to keep waiting. |
| Upstream work overlaps ours and changes shape under us (linking, platform files, keyboard, sheets) | `docs/upstream-watch.md` rechecked at each wave start (U22). "Gate on" rows block the overlapping work. |
| The patched demo app hides a gap that stock Nitro UI shows | U20 and the stock Nitro UI gate run sync-lab without `patches/`. |

## Sources & Research

- Repo map of exports, dependencies, the 26-directory import cycle, core-to-feature wiring points, native base classes and rename sites: the research dossier from this planning run. Key anchors are `router/augment.ts`, `router/createRouter.ts:349-425`, `router/route.ts:248-286`, `middleware/compose.ts:57-125`, `entry/index.tsx:1-88`, `plugin/footer.ts:18-68`, `plugin/db.ts:44-68`, `cli/setup.ts:1-83`, and `ios/NitroRouterAppDelegate.swift`.
- TanStack Start augments `FilebaseRouteOptionsInterface` from `start-client-core`, repeating core's generic header, and wires runtime separately (TanStack/router main). That's the basis for KTD4.
- Expo: `peerDependencies: { expo: '*' }` in feature packages plus `expo-doctor` version checks. App-delegate subscribers and lifecycle listeners in `expo-modules-core` are the basis for KTD8 and KTD11. Expo has no package-provided CLI commands, so KTD17 is new design.
- Nitro UI `discoverModules` links only direct `dependencies` and `optionalDependencies`. Module-name and `nitro-core` version constraints from `nitro-ui-cli` source are the basis for KTD9 and KTD10.
- Changesets 3.1 `fixed` groups and `pre` mode; `bun publish` lacks provenance; npm trusted publishing is configured per package. These are the basis for KTD11 and KTD12.
- Upstream state on 2026-12-06: Nitro UI 0.3.0 with no new release, 70 unreleased commits and 223 open PRs on main, and the PRs in `docs/upstream-watch.md`. Nitro V1 merged to `margelo/nitro` main on 2026-12-05. We already run its nightly (alpha.137). Nitro UI depends on `com.google.android.material:material:1.14.0`. These are the basis for KTD20–KTD25.
- Learnings: `docs/solutions/telemetry-adapters.md` (native start before bundle load, consent), the developer-experience notes on stale dev servers and bun patch/nitrogen reformatting, and the simulator entitlements note (App Group checks need signed builds).
