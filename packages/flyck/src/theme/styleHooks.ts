// What `@flyck/style` hands the theme. Free of runtime imports, so the devtools panel can read it.

/** Custom property values per colour scheme; `all` holds in both. */
export interface ThemeRootVariables {
  all?: Readonly<Record<string, string>>;
  light?: Readonly<Record<string, string>>;
  dark?: Readonly<Record<string, string>>;
}

/** Where theme colours go: `@flyck/style`'s root variables, keyed so one owner can replace its own. */
export type SetRootVariables = (key: string, variables: ThemeRootVariables | undefined) => void;

/** What `@flyck/style` hands the theme: where theme colours go, and its styled-view inspector. */
export interface ThemeStyles {
  setRootVariables: SetRootVariables;
  inspectStyledViews?: (inspector: StyledViewInspector) => () => void;
}

/** A styled view the inspector reports: its class names and the native props they resolved to. */
export interface InspectedStyledView {
  id: string;
  component: string;
  className: string;
  native: { layout?: object; style?: object; text?: object };
  /**
   * The view's native hybrid object now, or null once it is detached; for tap inspection, which
   * matches a tapped native view to the styled view that drew it. Read it only while inspecting.
   */
  view?: () => unknown;
}

/** Hears styled views mount, change and unmount. */
export interface StyledViewInspector {
  report(view: InspectedStyledView): void;
  remove(id: string): void;
}

let hooks: ThemeStyles | undefined;
const listeners = new Set<(next: ThemeStyles) => void>();

/**
 * `@flyck/style` calls this when it loads. The theme works without it; with it, Tailwind and StyleX
 * classes get the theme's colours, including a theme that registered first.
 */
export function provideThemeStyles(next: ThemeStyles): void {
  hooks = next;
  for (const listener of listeners) listener(next);
}

/** Calls `onProvided` when `@flyck/style` provides its hooks; returns a function that stops. */
export function onThemeStyles(onProvided: (next: ThemeStyles) => void): () => void {
  listeners.add(onProvided);
  return () => listeners.delete(onProvided);
}

/** The styled-view inspector `@flyck/style` provided, if it is installed. */
export const themeStyles = (): ThemeStyles | undefined => hooks;
