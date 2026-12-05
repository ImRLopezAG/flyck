# settings

A reference app for preferences that outlive a launch: an MMKV collection holds the theme, language and toast position, and each change applies as soon as it is made.

## Run it

From this folder:

```sh
bun install                 # at the repo root, once
bun run build               # at the repo root: native bundles resolve nitro-router from its dist
bunx nitro-ui prepare
bunx nitro-ui ios --device <UDID>
bunx nitro-ui android --device <adb-serial>
```

`bunx nitro-ui start` runs the dev server. Harness tests are in `__tests__/` (`bunx nitro-ui test --platform ios`). The app answers to `nrsettings://`, for example `nrsettings://appearance`.

## What it shows

- **MMKV collection.** `src/preferences.ts` keeps one row in `mmkvCollectionOptions`; `loadPreferences` runs in `__root`'s `beforeLoad`, so saved choices apply before the first screen.
- **Theme.** `src/theme.ts` uses system colours per platform. The appearance screen switches system, light or dark with `useTheme().setColorScheme`.
- **Tailwind and StyleX.** `/appearance` styles its card with Tailwind classes and `/appearance-stylex` is the same screen written in StyleX. Both read the theme as `--color-theme-*` variables.
- **Language.** `nitro-router/i18n` with English and Spanish catalogs in `src/locales`; `/language` switches in place.
- **Toasts.** `__root`'s `toast` option is a function, so every toast shows at the saved position.
- **Permissions.** `/notifications` reads `usePermission`; `/reminders` needs notifications and shows an explain-first screen with `permissionComponent`.
- **Flags.** The "Experimental" section on the home screen follows the `experimental-section` flag.
- **Forms.** `/profile` uses `useRouteForm` with `preventLeave`, saves into the collection and shows a toast.

## Check it by hand

1. Set Dark in Appearance. The whole app changes at once. Force-quit and relaunch: it is still dark.
2. Pick Español in Language. Titles and rows change at once, and survive a relaunch.
3. Pick Bottom in Notifications and tap "Show a toast". It appears at the bottom, and so does the toast from saving the profile.
4. Compare `/appearance` with `/appearance-stylex`: the cards look the same in light and dark.
