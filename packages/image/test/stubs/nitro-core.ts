// Unit tests run without the native runtime; tests swap the native cache with setImageCacheNative.
export const NitroModules = {
  getHybridClass(name: string): never {
    throw new Error(`no native ${name} in unit tests`);
  },
};
export const Android = () => () => {};
export const iOS = () => () => {};
