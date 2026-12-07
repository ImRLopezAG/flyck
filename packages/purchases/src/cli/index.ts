import type { CliModule } from "flyck/cli-kit";

/** The `flyck add purchases` declaration: registers the bundler plugin in app.json. */
export const defaultPlugin: CliModule["defaultPlugin"] = "@flyck/purchases/plugin";
