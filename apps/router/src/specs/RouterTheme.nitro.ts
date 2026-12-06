import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/RouterTheme";

/**
 * Resolves system colours for the theme and keeps the user's colour scheme choice across
 * launches.
 */
@Android({ language: "kotlin", implementation: { className: "HybridRouterTheme" } })
@iOS({ language: "swift", implementation: { className: "HybridRouterTheme" } })
export declare class RouterTheme extends HybridObject {
  public constructor();
  /**
   * Each named system colour as a 0xRRGGBBAA number in the light or dark scheme, or -1 for a name
   * the platform does not know. iOS takes `UIColor` names such as `systemBlue`; Android takes
   * Material colour roles such as `primary`, from the system's dynamic palette with `dynamic`.
   */
  systemColors(names: string[], dark: boolean, dynamic: boolean): number[];
  /**
   * Gives native controls, dialogs and sheets the app's palette: a Material scheme seeded from
   * `primary` (0xRRGGBBAA, or -1 for the platform's own), or the wallpaper's with `dynamic`, in
   * the light or dark scheme. Android also matches the status and navigation bar icons to the
   * scheme. Returns the scheme's `surface`, `surfaceContainer`, `onSurface`, `onSurfaceVariant`,
   * `primary`, `outlineVariant` and `surfaceContainerHigh` as 0xRRGGBBAA numbers on Android, and
   * nothing on iOS, whose controls follow the system's own colours.
   */
  applyControlTheme(primary: number, dynamic: boolean, dark: boolean): number[];
  /** The stored colour scheme choice: `light`, `dark` or `system`. */
  storedColorScheme(): string;
  storeColorScheme(scheme: string): void;
}
