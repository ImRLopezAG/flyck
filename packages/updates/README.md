# @flyck/updates

Over-the-air JavaScript updates for Flyck apps on Nitro UI: ed25519-signed manifests, SHA-256-verified downloads, runtime-version compatibility and automatic rollback, with a `flyck update publish` command that writes a static directory for any host.

Run `flyck add updates`, make a signing key with `flyck update keygen`, set `url` and `publicKey` on `@flyck/updates/plugin` in app.json, run `flyck setup`, and publish with `flyck update publish --key <private.pem>`. See `apps/docs/content/docs/(framework)/features/updates.mdx`.
