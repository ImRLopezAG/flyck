// Unit tests run without the native runtime. Tests register fake hybrid classes by name here.
export const fakeHybridClasses: Record<string, new () => unknown> = {};

export const NitroModules = {
  getHybridClass(name: string): new () => unknown {
    const found = fakeHybridClasses[name];
    if (found === undefined) throw new Error(`no native ${name} in unit tests`);
    return found;
  },
};
export const Android = () => () => {};
export const iOS = () => () => {};
