# @flyck/flags

Feature flags, experiments and flag-gated routes for Flyck apps.

Install with `flyck add flags`, which lists `@flyck/flags/plugin` in `app.json`. Declare flags with `defineFlags` in `src/flags.ts` (or the file named by flyck/plugin's `flagsEntry`) and pass an adapter from `@flyck/flags` to the root route's `flags` option. Routes can then use the `flag` and `variant` options. Flags are cached with `nitro-mmkv`, an optional peer. Tests that build routers by hand import `@flyck/flags/register` first.
