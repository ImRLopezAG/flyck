import { NitroModules } from "nitro-core";

/** Where each helper's native module comes from: its package, and the class it registers. */
export interface DeviceModule {
  /** The package that links the module into an app. */
  readonly pkg: string;
  /** The C++ namespace and class name nitrogen registers, such as `haptics.Haptics`. */
  readonly name: string;
}

const loaded = new Map<string, unknown>();

/**
 * The helper's native module, created on first use. Helpers are separate packages, so an app that
 * never installed one gets a clear error naming it instead of a missing-class failure.
 */
export function loadDevice<T>(module: DeviceModule): T {
  const cached = loaded.get(module.name);
  if (cached !== undefined) return cached as T;
  let created: T;
  try {
    // What nitrogen's generated binding does; importing that CommonJS file would need the package at bundle time.
    const Hybrid = NitroModules.getHybridClass(module.name) as new () => T;
    created = new Hybrid();
  } catch (cause) {
    throw new Error(
      `nitro-router: this needs ${module.pkg}. Add it to the app's dependencies and run nitro-ui prepare.`,
      { cause },
    );
  }
  loaded.set(module.name, created);
  return created;
}
