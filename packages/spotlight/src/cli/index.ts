import type { CliModule } from "flyck/cli-kit";

/** The `flyck add spotlight` declaration: registers the bundler plugin in app.json. */
export const defaultPlugin: CliModule["defaultPlugin"] = "@flyck/spotlight/plugin";
