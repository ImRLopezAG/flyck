# @flyck/updates

Over-the-air JavaScript updates for Flyck apps on Nitro UI: ed25519-signed manifests, SHA-256-verified downloads, runtime-version compatibility and automatic rollback, with a `flyck update publish` command that writes a static directory for any host.

Run `flyck add updates`, make a signing key with `flyck update keygen`, set `url` and `publicKey` on `@flyck/updates/plugin` in app.json, run `flyck setup`, and publish with `flyck update publish --key <private.pem>`. See `apps/docs/content/docs/(framework)/features/updates.mdx`.

## Schema compatibility and recovery

Set `schemaVersion` (a string such as `"notes-2"`) alongside `runtimeVersion` in the updates plugin. Run `flyck setup`, rebuild both native apps and publish from that same configuration. The signed manifest and cached bundle must match the embedded schema exactly. An omitted version matches only another omitted version. Checks report `schemaMismatch` on disagreement. Ship a new binary and runtime version for every change to the migration journal. The version is an app declaration. Native selection cannot inspect arbitrary databases or detect a mislabeled release.

Call `markHealthy()` on **every** launch after migrations and first usable render, including embedded recovery. A cold start without acknowledgment quarantines the previous download, even if an earlier session was healthy. Reloading within the same process does not count. Two consecutive failed downloaded launches force the embedded bundle and block downloads (`safeMode`). Check `currentUpdate().isSafeMode` to offer recovery. A healthy embedded launch releases the hold, keeping other staged downloads and the failed IDs. Rollback only removes update files. Never clear user databases or offline queues to recover from a newer schema. Keep the recovery UI usable without opening an incompatible database.
