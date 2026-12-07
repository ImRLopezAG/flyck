declare module "@tanstack/router-core" {
  interface RootRouteOptionsExtensions {
    /**
     * The app's flag provider. Cached values are read before the first load, and a fetch at start
     * and on each return to the foreground keeps them fresh. Flag names are typed from `src/flags.ts`.
     */
    flags?: import("./types").FlagsOptions;
  }
  interface UpdatableRouteOptionsExtensions {
    /**
     * The route is not found while this flag is off, including through a deep link. A flag turned
     * on or off while the app runs reloads the route.
     */
    flag?: import("./types").BooleanFlagName;
    /**
     * Shows the screen of the user's variant in an experiment; `component` shows while the
     * provider has assigned none. The first screen shown sends the experiment's exposure event.
     */
    variant?: import("./route").RouteVariant<import("./types").ExperimentName>;
  }
}
export {};
