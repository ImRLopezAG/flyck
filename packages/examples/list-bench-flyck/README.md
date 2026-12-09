# ListBenchFlyck

A Flyck app.

```sh
bun install          # also runs `nitro-ui prepare`
bun run setup        # writes the native files app.json describes
bun run ios          # or: bun run android
```

Routes live in `src/routes`. Add a feature with `bunx flyck add <name>`, for example `bunx flyck add db`.

`flyck setup` owns the native settings that app.json describes (deep links, the app icon, permissions). Run it again after editing app.json, or `bunx flyck doctor` to check for drift.

A release build signs with the Android debug keystore so it runs during development. Before you ship, give the release build its own signing config with your upload key; see `android/app/build.gradle.kts`.
