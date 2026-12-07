import type { CliModule } from "flyck/cli-kit";

/** The `flyck add env` declaration: registers the bundler plugin in app.json. */
export const defaultPlugin: CliModule["defaultPlugin"] = "@flyck/env/plugin";
