# __APP_NAME__

A Flyck app.

```sh
bun install          # also runs `nitro-ui prepare`
bun run setup        # writes the native files app.json describes
bun run ios          # or: bun run android
```

Routes live in `src/routes`. Add a feature with `bunx flyck add <name>`, for example `bunx flyck add db`.

`flyck setup` owns the native settings that app.json describes (deep links, the app icon, permissions). Run it again after editing app.json, or `bunx flyck doctor` to check for drift.

A local release build signs with the Android debug keystore so it runs during development. For store artifacts, run `bunx flyck release android` with your upload key in `FLYCK_ANDROID_KEYSTORE`, `FLYCK_ANDROID_KEYSTORE_PASSWORD`, `FLYCK_ANDROID_KEY_ALIAS` and `FLYCK_ANDROID_KEY_PASSWORD`, and `bunx flyck release ios --team-id <id>` (or `FLYCK_IOS_TEAM_ID`).
