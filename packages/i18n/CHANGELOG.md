# @flyck/i18n

## 0.0.1-alpha.1

### Patch Changes

- 421ac2d: Build tooling resolves modules the way TypeScript and Node do, and devtools and i18n keep what they promise.

  - tsconfig `paths` from a base config shared by two `extends` parents now apply through the later parent, as TypeScript reads them.
  - Development builds compile linked workspace packages from `src` for root shorthand and conditional exports, including array targets. Arrays and conditions follow Node's fallback order, and an `exports` field Node rejects as invalid is left to the bundler.
  - The `linking` option treats schemes and domains that differ only in case as one entry, keeping the first spelling.
  - App setup instructions consistently format `cd` commands on Windows and POSIX. They quote paths with spaces and handle names beginning with `-` on POSIX. On Windows, a folder name containing `%`, `!`, `$`, a backtick, square brackets or curly double quotes gets a plain instruction to open the folder instead of a command.
  - The devtools network panel hides URLs nested in the path, including plain `/proxy/https://…`, encoded `/proxy/https%3A%2F%2F…` and protocol-relative `/proxy///example.com/…`, and refuses to mock or replay them. Ordinary drive paths such as `/proxy/C:/report.pdf` stay eligible. The panel also withholds `mailto:`, `tel:`, `sms:`, `data:` and `javascript:` URIs in the path and private path names encoded more than once.
  - i18n extraction picks up route option functions written with quoted keys, such as `'screenOptions': ({ t }) => …`, and quoted `headerSearch` and `placeholder` keys.

- a981d1a: Preserve callback receivers, share the clipboard listener across mounted readers, and isolate widget and feature flag subscriber errors. Distinguish absent drawer parameters from literal strings and validate release names before generating artifacts.
- 91c01d2: A production build fails on extraction diagnostics, such as a reassigned translator, as `flyck i18n check` already did, instead of only warning and shipping untranslated calls.
- ce60b88: The `Intl.getCanonicalLocales` polyfill now reuses the copy of the locale alias table that `@formatjs/intl-locale` already ships. This makes an app's `main.js` about 245 KiB smaller. It still installs only when the runtime's implementation fails the formatjs check.
- be9c1e4: `flyck i18n check --strict` fails when a target catalog has an empty or fuzzy entry, and lists the untranslated ids per locale. Plain `check` and the production build still accept untranslated entries, so apps mid-translation keep building.
- eb8bb29: Catalog validation accepts a translation that uses an argument with a different but compatible role, such as `{count} ファイル` for an English plural or `{n, number}` for `{n}`; it still fails on unknown or missing arguments and on roles that format another kind of value.
- 2592ef9: The router entry loads the Intl plural-rule and relative-time polyfills itself, so apps that never import `@flyck/i18n` directly still format plurals correctly on Hermes.
- 230aaf5: Development extraction is faster: each source file's extraction is cached by a hash of its contents, unchanged catalogs are recognised by their bytes before any parsing, and the locale modules share one parsed source catalog until its file changes.
- 6cb3782: Untranslated messages reuse one source-locale formatter per message and cache their ids instead of building a translator and hashing the message on every call, and a missing translation warns once in development instead of on every render.
- b607d55: Untranslated and fuzzy messages in a locale's catalog are shipped apart from its translations and formatted with the source locale's plural rules ("21 items", not "21 item" in Russian), and flyck's built-in translations now win over that English fallback.
- e3fc509: Plural-rules and relative-time data for each locale now loads with that locale's catalog chunk instead of at startup. The polyfills and the source locale's data stay eager.
- d007eeb: `matchLocale` drops subtags one by one and then accepts any shipped locale of the same language, so pt-PT picks pt-BR, en-GB picks en-US and zh-Hant-TW picks zh-Hant instead of falling back to the source locale.
- a3a687c: The bundler plugin packs the CLDR likely-subtags table that `@formatjs/intl-getcanonicallocales` ships, and that `Intl.Locale#maximize`, `#minimize` and locale matching read. The packed table is decoded the first time something reads it, with the same keys, values and key order. An app's `main.hbc` is about 153 KiB smaller, and the table is no longer built at startup. If the formatjs module does not have the expected shape, or the packed form does not decode back to the same table, the module is left unchanged.
- eb4cab0: A plain `{n}` in the English message now only accepts a plain, number, plural, selectordinal or select argument in a translation; `{n, date}` or `{n, time}` is reported as `argument-role`.
- c4932a7: A start-up catalog that failed to load is loaded again on the next use of the translator, instead of leaving the app on source-language text until a locale change.
- f5a8e36: The source locale's catalog is now a `messages.pot` template: each entry keeps its text in `msgid`, and `msgstr` stays empty instead of repeating it. Other locales stay `<locale>.po`. An app with an older `<sourceLocale>.po` keeps building in development; the next `flyck i18n extract` (or dev build) writes `messages.pot` and removes the old file. A production build or `flyck i18n check` before that reports that `messages.pot` is missing. The app bundle is unchanged.
- Updated dependencies [bc4f34f]
- Updated dependencies [c1ed34a]
- Updated dependencies [9750882]
- Updated dependencies [421ac2d]
- Updated dependencies [a981d1a]
- Updated dependencies [fcf07d1]
- Updated dependencies [fd53a59]
- Updated dependencies [9a5f0bc]
- Updated dependencies [82c43f1]
- Updated dependencies [8205d83]
- Updated dependencies [0bb88f4]
- Updated dependencies [279b1fb]
- Updated dependencies [cc30e0e]
- Updated dependencies [8ae65e6]
- Updated dependencies [8fe78ad]
- Updated dependencies [e0c2269]
- Updated dependencies [a981d1a]
- Updated dependencies [93c021f]
- Updated dependencies [d3faf06]
- Updated dependencies [27bb1f4]
- Updated dependencies [fca3ae1]
- Updated dependencies [f5ef71d]
- Updated dependencies [19a5b1e]
- Updated dependencies [f9abbd7]
- Updated dependencies [73d079d]
- Updated dependencies [ea1ddc4]
- Updated dependencies [ccb84fe]
- Updated dependencies [16c8317]
- Updated dependencies [0bd5c4e]
- Updated dependencies [40aa498]
- Updated dependencies [c30a58f]
- Updated dependencies [a981d1a]
- Updated dependencies [8f5242d]
- Updated dependencies [e6c2c64]
- Updated dependencies [cd72b0c]
- Updated dependencies [c03b5b8]
- Updated dependencies [2ec6af8]
- Updated dependencies [c3d7879]
- Updated dependencies [84b9c2a]
- Updated dependencies [8b4d3c1]
- Updated dependencies [0e4bdd4]
- Updated dependencies [ce8fee0]
- Updated dependencies [14e5d2d]
- Updated dependencies [71980e6]
- Updated dependencies [4984930]
- Updated dependencies [db821eb]
- Updated dependencies [e7c29a4]
- Updated dependencies [ab720d2]
- Updated dependencies [20bd523]
  - flyck@0.0.1-alpha.1

## 0.0.1-alpha.0

### Patch Changes

- Updated dependencies
  - flyck@0.0.1-alpha.0
