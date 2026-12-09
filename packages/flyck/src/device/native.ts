import { NitroModules } from "nitro-core";

/** Where each helper's native module comes from: its package, and the class it registers. */
export interface DeviceModule {
  /** The `@flyck/device` entry that holds the module, such as `@flyck/device/haptics`. */
  readonly pkg: string;
  /** The C++ namespace and class name nitrogen registers, such as `haptics.Haptics`. */
  readonly name: string;
}

const loaded = new Map<string, unknown>();

/**
 * The helper's native module, created on first use. Each helper is a separate native module that an
 * app links only when its app.json `modules` lists it, so an app that did not gets a clear error
 * naming it instead of a missing-class failure.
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
      `flyck: this needs ${module.pkg}. Add @flyck/device to the app's dependencies, list "${module.pkg.slice("@flyck/device/".length)}" in the @flyck/device/plugin "modules" option (or use "auto"), run flyck prepare and rebuild the app.`,
      { cause },
    );
  }
  loaded.set(module.name, created);
  return created;
}
