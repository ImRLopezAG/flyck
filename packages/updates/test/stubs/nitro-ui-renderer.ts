// Node stand-in for the renderer in unit tests: reloading records the call.
export const reloads: number[] = [];
export const Application = {
  reloadRuntime(): void {
    reloads.push(Date.now());
  },
};
