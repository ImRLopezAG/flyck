// Node stand-in for nitro-core in unit tests: there are no native hybrid objects to create.
export const NitroModules = {
  getHybridClass(name: string): never {
    throw new Error(`No native module in unit tests: ${name}`);
  },
};
