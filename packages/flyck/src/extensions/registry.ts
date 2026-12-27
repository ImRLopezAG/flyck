import type { AnyFlyck } from "../router/createRouter";
import type { OptionDeclaration, RuntimeExtension } from "./define";
// perf — begin
import { recordPackageRegistration, timePackageInit } from "../kit/perf";
/** Defined by the bundler: true in development, false in release builds, which drop the timing. */
declare const __DEV__: boolean;
// perf — end

/**
 * Options that keep a screen from loading unprotected. The core owns this list itself, so a
 * missing prelude, stale build metadata or an entry that skips registration can never let one
 * through unchecked: using one before its owner registers always fails.
 */
const protectingOptions: Readonly<Record<string, string>> = {
  biometric: "@flyck/auth",
  permissions: "@flyck/permissions",
  // A flag closes a screen until it is on. `variant` only picks which screen renders, so it isn't here.
  flag: "@flyck/flags",
};

function missingOwner(key: string, owner: string) {
  return new Error(`flyck: option ${key} needs ${owner}. Run flyck add ${owner.replace(/^@flyck\//, "")}.`);
}

export function createExtensionRegistry() {
  const registered = new Map<string, RuntimeExtension>();
  // Services by name, built on first lookup and dropped when an extension is defined or removed;
  // hooks look services up on every render.
  let services: Map<string, unknown> | undefined;
  const owners = {
    route: new Map<string, string>(),
    root: new Map<string, string>(),
    register: new Map<string, string>(),
  };
  const connections = new WeakMap<object, () => void>();
  const claims = (declaration: OptionDeclaration) =>
    [
      [owners.route, declaration.routeOptions ?? []],
      [owners.root, declaration.rootOptions ?? []],
      [owners.register, declaration.registerKeys ?? []],
    ] as const;
  function declare(declaration: OptionDeclaration) {
    for (const [map, keys] of claims(declaration)) {
      for (const key of keys) {
        const reserved = Object.hasOwn(protectingOptions, key) ? protectingOptions[key] : undefined;
        if (map !== owners.register && reserved !== undefined && reserved !== declaration.name) {
          throw new Error(`flyck: option ${key} is claimed by both ${reserved} and ${declaration.name}.`);
        }
        const previous = map.get(key);
        if (previous !== undefined && previous !== declaration.name) {
          throw new Error(`flyck: option ${key} is claimed by both ${previous} and ${declaration.name}.`);
        }
      }
    }
    for (const [map, keys] of claims(declaration)) for (const key of keys) map.set(key, declaration.name);
  }
  return {
    declare,
    define(extension: RuntimeExtension) {
      if (registered.has(extension.name)) throw new Error(`flyck: extension ${extension.name} is already registered.`);
      declare(extension);
      registered.set(extension.name, extension);
      services = undefined;
      // perf — begin
      if (typeof __DEV__ !== "undefined" && __DEV__) recordPackageRegistration(extension.name);
      // perf — end
      return () => {
        if (registered.get(extension.name) === extension) {
          registered.delete(extension.name);
          services = undefined;
        }
      };
    },
    extensions: () => [...registered.values()],
    assertOptions(options: unknown, kind: "route" | "root") {
      if (options === undefined || options === null) return;
      const values = options as Record<string, unknown>;
      for (const [key, owner] of Object.entries(protectingOptions)) {
        if (values[key] !== undefined && !registered.has(owner)) throw missingOwner(key, owner);
      }
      for (const [key, owner] of owners[kind]) {
        if (values[key] !== undefined && !registered.has(owner)) throw missingOwner(key, owner);
      }
    },
    connect(router: AnyFlyck, context: { slot?: string; main?: boolean }) {
      const connected = connections.get(router);
      if (connected !== undefined) return connected;
      const stops: (() => void)[] = [];
      let active = true;
      const disconnect = () => {
        if (!active) return;
        active = false;
        for (const stop of stops) stop();
      };
      try {
        for (const extension of registered.values()) {
          const run = () => extension.connect?.(router, context);
          // perf — begin
          const timed = typeof __DEV__ !== "undefined" && __DEV__ && extension.connect !== undefined;
          // perf — end
          const stop = timed ? timePackageInit(extension.name, "connect", run) : run();
          if (stop !== undefined) stops.push(stop);
        }
      } catch (error) {
        disconnect();
        throw error;
      }
      connections.set(router, disconnect);
      return disconnect;
    },
    service<T>(name: string): T | undefined {
      if (services === undefined) {
        services = new Map();
        for (const extension of registered.values()) {
          for (const [key, value] of Object.entries(extension.services ?? {})) {
            // The first extension to offer a name keeps it, as the scan did.
            if (value !== undefined && !services.has(key)) services.set(key, value);
          }
        }
      }
      return services.get(name) as T | undefined;
    },
  };
}

export const extensionRegistry = createExtensionRegistry();
