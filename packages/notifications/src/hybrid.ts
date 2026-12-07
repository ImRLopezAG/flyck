import { NitroModules } from "nitro-core";

/** Creates flyck's hybrid object `name`, or returns undefined when the native module is missing. */
export function loadHybrid<T>(name: string, onMissing?: (error: unknown) => void): T | undefined {
  try {
    // What nitrogen's generated binding does; importing that CommonJS file would bundle it into dist.
    const Hybrid = NitroModules.getHybridClass(`flyck_notifications.${name}`) as new () => T;
    return new Hybrid();
  } catch (error) {
    onMissing?.(error);
    return undefined;
  }
}
