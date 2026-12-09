// Unit tests run without the native runtime; tests swap the natives with setAudioNatives.
export const NitroModules = {
  getHybridClass(name: string): never {
    throw new Error(`no native ${name} in unit tests`);
  },
};
export const Android = () => () => {};
export const iOS = () => () => {};
