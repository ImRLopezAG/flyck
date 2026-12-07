export const defaultPlugin = ["@flyck/maps/plugin", { enabled: true }];
export const commands = [{ name: "maps", description: "Inspect maps", run: () => 0 }];
export const doctor = [() => []];
export const linking = () => ({ schemes: ["maps-callback"] });
