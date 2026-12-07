import { NitroModules } from "nitro-core";

/** The FlyckSpotlight module's namespace, which nitrogen prefixes every hybrid name with. */
const NAMESPACE = "flyck_spotlight";

/** Creates this package's hybrid object `name`, or returns undefined when the native module is missing. */
export function loadHybrid<T>(name: string, onMissing?: (error: unknown) => void): T | undefined {
  try {
    // What nitrogen's generated binding does; importing that CommonJS file would bundle it into dist.
    const Hybrid = NitroModules.getHybridClass(`${NAMESPACE}.${name}`) as new () => T;
    return new Hybrid();
  } catch (error) {
    onMissing?.(error);
    return undefined;
  }
}

/** Creates this package's hybrid object `name`, throwing when the native module is missing. */
export const create = <T>(name: string) => new (NitroModules.getHybridClass(`${NAMESPACE}.${name}`) as new () => T)();
