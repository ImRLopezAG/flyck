/** The Nitro UI packages a capability can depend on. */
export type NitroUiPackage =
  | "nitro-ui-navigation"
  | "nitro-ui-renderer"
  | "nitro-ui-runtime"
  | "nitro-ui-bundler"
  | "nitro-core";

/**
 * A Flyck feature that needs Nitro UI support stock releases may lack. Flyck keeps the feature's
 * API either way; without the support the feature does nothing and warns once in development.
 */
export interface CapabilityDefinition {
  /** The Flyck API the warning names, such as `headerSearch`. */
  id: string;
  /** The Nitro UI package that has to carry the support. */
  package: NitroUiPackage;
  /** What the support does, for the compatibility table and `flyck doctor`. */
  summary: string;
  /**
   * Whether the installed package has the support: the native module, a spec method or a view
   * prop it exports. `undefined` when it can't tell, which leaves the decision to the version.
   */
  probe?: () => boolean | undefined;
  /** The first release of `package` with the support; undefined while no release has it. */
  minVersion?: string;
  /** The upstream pull request that adds it, when there is one. */
  pr?: string;
  /** The screen options that use it; they are left out of the native screen when it's missing. */
  options?: readonly string[];
  /** Platforms the feature exists on; it is never reported elsewhere. */
  platforms?: readonly ("ios" | "android")[];
  /** Native behaviour with no option to watch: reported once when the router connects. */
  startup?: boolean;
}

const loaded = new Map<NitroUiPackage, object>();

/**
 * Hands the capability probes a Nitro UI package's module. Flyck's core loads nitro-ui-navigation
 * only with its native navigators, so they provide it; until then nothing of it is gated.
 */
export function provideNitroModule(name: NitroUiPackage, module: object): void {
  loaded.set(name, module);
}

/** The module of `name` provided to the probes, if any. */
export function nitroModule(name: NitroUiPackage): object | undefined {
  return loaded.get(name);
}

const capabilities = new Map<string, CapabilityDefinition>();

/** Registers a requirement on Nitro UI. The returned function removes the registration. */
export function defineCapability(definition: CapabilityDefinition): () => void {
  if (capabilities.has(definition.id)) throw new Error(`flyck: capability ${definition.id} is already defined.`);
  capabilities.set(definition.id, definition);
  return () => {
    if (capabilities.get(definition.id) === definition) capabilities.delete(definition.id);
  };
}

export function getCapability(id: string): CapabilityDefinition | undefined {
  return capabilities.get(id);
}

export function listCapabilities(): CapabilityDefinition[] {
  return [...capabilities.values()];
}
