const IOS_BASE = { from: "NitroUIAppDelegate", to: "FlyckAppDelegate", module: "Flyck" };
const subclassesRouterAppDelegate = (source: string) => /:\s*FlyckAppDelegate\b/.test(source);
export function withAppDelegateBase(source: string): string | undefined {
  if (subclassesRouterAppDelegate(source)) return source;
  const base = new RegExp(String.raw`(class\s+\w+\s*:\s*)${IOS_BASE.from}\b`);
  if (!base.test(source)) return undefined;
  let next = source.replace(base, `$1${IOS_BASE.to}`);
  if (!new RegExp(String.raw`^import[ \t]+${IOS_BASE.module}[ \t]*$`, "m").test(next)) {
    const imports = [...next.matchAll(/^(?:public |internal )?import[ \t]+\S+[ \t]*$/gm)];
    const last = imports.at(-1);
    const at = last === undefined ? 0 : last.index + last[0].length + 1;
    next = `${next.slice(0, at)}import ${IOS_BASE.module}\n${next.slice(at)}`;
  }
  return next;
}
