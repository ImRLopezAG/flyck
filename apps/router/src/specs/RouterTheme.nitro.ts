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
  /** The stored colour scheme choice: `light`, `dark` or `system`. */
  storedColorScheme(): string;
  storeColorScheme(scheme: string): void;
}
