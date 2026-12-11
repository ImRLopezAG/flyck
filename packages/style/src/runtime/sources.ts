import { Appearance, useRootContext } from "nitro-ui-renderer";
import { useCallback, useSyncExternalStore } from "react";

/** A value styles can depend on, read and observed outside React. */
export interface ConditionSource<T> {
  get(): T;
  subscribe(onChange: () => void): () => void;
  /**
   * For a colour scheme source: it follows the platform's interface style, as one that forces a scheme
   * through Nitro UI's `Appearance.setColorScheme` does. Native views then switch colour pairs themselves.
   */
  native?: boolean;
}

export interface WindowSize {
  width: number;
  height: number;
}

/** Sources that apps or the router can replace, for example to follow a theme's colour scheme. */
export interface ConditionSources {
  colorScheme: ConditionSource<"light" | "dark">;
  reducedMotion: ConditionSource<boolean>;
  /** Replaces the root view controller's size, which is read per root by default. */
  windowSize?: ConditionSource<WindowSize> | undefined;
}

/** A source holding a value set from JavaScript. */
export function createConditionSource<T>(initial: T): ConditionSource<T> & { set(value: T): void } {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      if (Object.is(next, value)) return;
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe(onChange) {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
  };
}

const systemColorScheme: ConditionSource<"light" | "dark"> = {
  native: true,
  get: () => (Appearance.getColorScheme() === "dark" ? "dark" : "light"),
  subscribe(onChange) {
    const subscription = Appearance.addOnColorSchemeChangedListener(onChange);
    return () => subscription.remove();
  },
};

/** Whether the system asks for reduced motion. Set it from a native module that reads the setting. */
export const reducedMotion = createConditionSource(false);

/** The platform's colour scheme, the default source, which native views follow on their own. */
export const platformColorScheme = systemColorScheme;

const sources: ConditionSources = { colorScheme: systemColorScheme, reducedMotion };
const changes = createConditionSource(0);

/** Replaces condition sources, such as the colour scheme with an app theme's. Styled views re-subscribe. */
export function setConditionSources(next: Partial<ConditionSources>) {
  Object.assign(sources, next);
  bumpSourceGeneration();
}

/** Re-renders views with runtime conditions, as after a source or a root variable changes. */
export function bumpSourceGeneration() {
  changes.set(changes.get() + 1);
}

const ignore = () => () => {};

/** Subscribes to a source only while `enabled`, so views that don't use a condition never re-render for it. */
function useSource<T>(source: ConditionSource<T>, enabled: boolean, fallback: T): T {
  const subscribe = useCallback(
    (onChange: () => void) => (enabled ? source.subscribe(onChange) : ignore()),
    [source, enabled],
  );
  const get = enabled ? () => source.get() : () => fallback;
  return useSyncExternalStore(subscribe, get);
}

/** Whether reduced motion is on now, read without subscribing. */
export const prefersReducedMotion = () => sources.reducedMotion.get();

/** Re-renders a subscribed view when the app swaps a source. */
export function useSourceGeneration(enabled: boolean) {
  return useSource(changes, enabled, 0);
}

/**
 * Whether the colour scheme follows the platform's interface style, so native views can switch colour
 * pairs on their own. A source an app sets in JavaScript does not, and keeps the JavaScript path.
 */
export const colorSchemeIsNative = () => sources.colorScheme.native === true;

/** The colour scheme now, read without subscribing. */
export const currentColorScheme = () => sources.colorScheme.get();

/** Observes the colour scheme outside React, following a source the app swaps in later. */
export function subscribeColorScheme(onChange: () => void): () => void {
  let source = sources.colorScheme;
  let unsubscribe = source.subscribe(onChange);
  const unsubscribeSwap = changes.subscribe(() => {
    if (sources.colorScheme === source) return;
    unsubscribe();
    source = sources.colorScheme;
    unsubscribe = source.subscribe(onChange);
    onChange();
  });
  return () => {
    unsubscribe();
    unsubscribeSwap();
  };
}

export const useColorSchemeCondition = (enabled: boolean) => useSource(sources.colorScheme, enabled, "light");
export const useReducedMotionCondition = (enabled: boolean) => useSource(sources.reducedMotion, enabled, false);

const NO_SIZE: WindowSize = { width: 0, height: 0 };

/** The size of the root this view renders in, which follows iPad split view and rotation. */
export function useWindowSizeCondition(enabled: boolean): WindowSize {
  const controller = useRootContext();
  const override = sources.windowSize;
  const source = useRootSizeSource(controller, override);
  return useSource(source, enabled, NO_SIZE);
}

type Controller = ReturnType<typeof useRootContext>;
const rootSizes = new WeakMap<Controller, ConditionSource<WindowSize>>();

function useRootSizeSource(controller: Controller, override: ConditionSource<WindowSize> | undefined) {
  if (override !== undefined) return override;
  let source = rootSizes.get(controller);
  if (source === undefined) {
    let snapshot: WindowSize | undefined;
    source = {
      get() {
        const frame = controller.view.getFrame();
        if (snapshot?.width !== frame.width || snapshot.height !== frame.height) {
          snapshot = { width: frame.width, height: frame.height };
        }
        return snapshot;
      },
      subscribe(onChange) {
        const subscription = controller.addOnSizeChangedListener(onChange);
        return () => subscription.remove();
      },
    };
    rootSizes.set(controller, source);
  }
  return source;
}

const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
type Insets = { top: number; right: number; bottom: number; left: number };
const rootInsets = new WeakMap<Controller, ConditionSource<Insets>>();

/** Safe-area insets of the closest view controller, read only by views whose styles use `env(safe-area-inset-*)`. */
export function useSafeAreaCondition(enabled: boolean): Insets {
  const controller = useRootContext();
  let source = rootInsets.get(controller);
  if (source === undefined) {
    let snapshot: Insets = NO_INSETS;
    source = {
      get() {
        const insets = controller.view.safeAreaInsets;
        const same =
          insets.top === snapshot.top &&
          insets.right === snapshot.right &&
          insets.bottom === snapshot.bottom &&
          insets.left === snapshot.left;
        if (!same) snapshot = { top: insets.top, right: insets.right, bottom: insets.bottom, left: insets.left };
        return snapshot;
      },
      subscribe(onChange) {
        const subscription = controller.addOnSafeAreaInsetsChangedListener(onChange);
        return () => subscription.remove();
      },
    };
    rootInsets.set(controller, source);
  }
  return useSource(source, enabled, NO_INSETS);
}
