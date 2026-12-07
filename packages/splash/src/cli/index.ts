import type { CliModule } from "flyck/cli-kit";

// `@flyck/splash`'s CLI contributions, which flyck finds through this package's `flyck` field.

/** What `flyck add @flyck/splash` writes to app.json. */
export const defaultPlugin: CliModule["defaultPlugin"] = "@flyck/splash/plugin";
