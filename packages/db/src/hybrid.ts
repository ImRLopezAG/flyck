import { NitroModules } from "nitro-core";
const NAMESPACE = "flyck_db";
export function createHybrid<T>(name: string): T {
  const Hybrid = NitroModules.getHybridClass(`${NAMESPACE}.${name}`) as new () => T;
  return new Hybrid();
}
