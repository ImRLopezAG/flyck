<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/brand/logo.svg" />
    <img src="assets/brand/logo.svg" alt="Flyck" height="64" />
  </picture>
</h1>

A mobile-only, file-based router for [Nitro UI](https://nitro-ui.com), built on `@tanstack/router-core`. Routes come from files, screens are native iOS and Android navigation, and features ship as separate `@flyck/*` packages you add when an app needs them.

Flyck runs on stock Nitro UI 0.4.0 from npm, with no forks and no patches in your app. Features that need unreleased Nitro UI work stay off on stock and say so with a dev warning.

**Status: alpha.** APIs can change between alpha releases.

## Get started

```bash
bun create flyck my-app
cd my-app
bun run ios      # or: bun run android
```

Add features with the CLI. It writes the dependency and the `app.json` entry, then runs setup:

```bash
bunx flyck add notifications
bunx flyck add db
```

## Packages

Every package below is released together, at one shared version.

| Package                | What it does                                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `flyck`                | The router: file routes, native stacks, tabs and sheets, middleware, linking, restore, theming, and the `flyck` CLI |
| `create-flyck`         | `bun create flyck`, the starter app                                                                                 |
| `@flyck/ui`            | Native iOS and Android controls, dialogs and toasts                                                                 |
| `@flyck/style`         | Tailwind v4 and StyleX, compiled to native style props at build time                                                |
| `@flyck/i18n`          | Source-first translations, locale switching and catalog tooling                                                     |
| `@flyck/db`            | Local SQLite, Drizzle, collections and optional sync                                                                |
| `@flyck/forms`         | TanStack Form bound to a route's screen, with a native discard prompt                                               |
| `@flyck/auth`          | Authentication, secure storage and biometrics                                                                       |
| `@flyck/permissions`   | Permission declarations, checks and explain-first route gating                                                      |
| `@flyck/notifications` | Push tokens, typed local notifications, and routing on tap                                                          |
| `@flyck/flags`         | Feature flags, experiments and flag-gated routes                                                                    |
| `@flyck/purchases`     | In-app purchases and entitlement routing on StoreKit 2 and Google Play Billing                                      |
| `@flyck/telemetry`     | Consent-controlled telemetry, crash reporting and analytics                                                         |
| `@flyck/share`         | The system share sheet for route links, URLs and files                                                              |
| `@flyck/spotlight`     | Spotlight on iOS and AppSearch on Android                                                                           |
| `@flyck/tasks`         | Background tasks and background transfers                                                                           |
| `@flyck/activity`      | Home-screen shortcuts, Handoff, widget data and Live Activities that open typed routes                              |
| `@flyck/env`           | Validated public env variables, inlined at build time                                                               |
| `@flyck/splash`        | An optional video intro for the splash screen                                                                       |
| `@flyck/devtools`      | A browser panel for navigators, routes, matches and timing, and an on-device URL overlay                            |
| `@flyck/testing`       | Test helpers for Flyck apps                                                                                         |
| `@flyck/device-*`      | Clipboard, haptics, the system photo picker and store review prompts                                                |

## Repository

| Path                              | What it holds                       |
| --------------------------------- | ----------------------------------- |
| `packages/flyck`                  | The core `flyck` package            |
| `packages/*`, `packages/device/*` | The `@flyck/*` feature packages     |
| `packages/create-flyck`           | The starter                         |
| `packages/examples`               | Example apps, built on the packages |
| `apps/docs`                       | The documentation site              |
| `docs/plans`                      | Design and implementation plans     |

Bun workspaces and Turborepo. After cloning:

```bash
bun install
sh scripts/install-git-hooks.sh
bun run build && bun run typecheck && bun run test && bun run lint && bun run format:check
```

The example apps apply a few Nitro UI patches from `patches/` while those changes wait upstream. Published packages never depend on them.

## Releasing

Releases go to npm through [trusted publishing](https://docs.npmjs.com/trusted-publishers): GitHub Actions proves its identity with OIDC, so no npm token is stored anywhere, and npm adds provenance to every package.

1. Add changesets as you work (`bun changeset`). The packages are one fixed group in `alpha` prerelease mode.
2. On `main`, run `bun changeset version`, commit, and wait for CI to pass on that commit.
3. Push the tag `v<version>`, for example `v0.0.1-alpha.0`. `release.yml` checks that CI passed on the tagged commit, packs and checks every tarball, publishes each one under the prerelease's dist-tag (`alpha`), and creates a GitHub prerelease from the changelog.

### One-time npm setup

For each published package (`flyck`, every `@flyck/*` package and `create-flyck`), add a trusted publisher on npmjs.com:

- **Repository:** `ImRLopezAG/flyck`
- **Workflow:** `release.yml`
- **Environment:** `npm`

Then set the package to disallow token publishing. In the GitHub repository, create the `npm` environment, and optionally require a reviewer.

## License

[MIT](LICENSE)
