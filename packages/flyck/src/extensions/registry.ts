import type { AnyFlyck } from "../router/createRouter";
import type { OptionDeclaration, RuntimeExtension } from "./define";

export function createExtensionRegistry() {
  const registered = new Map<string, RuntimeExtension>();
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
      return () => {
        if (registered.get(extension.name) === extension) registered.delete(extension.name);
      };
    },
    extensions: () => [...registered.values()],
    assertOptions(options: unknown, kind: "route" | "root") {
      if (options === undefined || options === null) return;
      for (const [key, owner] of owners[kind]) {
        if ((options as Record<string, unknown>)[key] !== undefined && !registered.has(owner)) {
          throw new Error(`flyck: option ${key} needs ${owner}. Run flyck add ${owner.replace(/^@flyck\//, "")}.`);
        }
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
          const stop = extension.connect?.(router, context);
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
      for (const extension of registered.values()) {
        if (extension.services?.[name] !== undefined) return extension.services[name] as T;
      }
      return undefined;
    },
  };
}

export const extensionRegistry = createExtensionRegistry();
