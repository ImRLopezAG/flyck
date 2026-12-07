// Flyck owns these types rather than re-exporting them from nitro-ui-navigation: stock Nitro UI
// doesn't export them yet, and published types must resolve against stock Nitro UI from npm.
// The values match the tab bar options the capability-gated tab variants pass through.

/** How the tab bar shrinks as content scrolls (iOS 26 tab bar minimize behaviour). */
export type TabBarMinimizeBehavior = "automatic" | "never" | "onScrollDown" | "onScrollUp";

/** Which tab items show their title (Android Material navigation bar label visibility). */
export type TabBarLabelVisibility = "auto" | "labeled" | "selected" | "unlabeled";
