import { DynamicCodeBlock } from "fumadocs-ui/components/dynamic-codeblock";
import flyck from "../../../../packages/flyck/package.json";
import starter from "../../../../packages/create-flyck/template/package.json";

/** The version every Flyck package is released at, read from `packages/flyck/package.json` at build time. */
export const flyckVersion = flyck.version;

/** `alpha` for `0.0.1-alpha.0`, `latest` for a stable release: the npm dist-tag the release publishes under. */
export const flyckDistTag = /-([a-z]+)/.exec(flyck.version)?.[1] ?? "latest";

export function FlyckVersion() {
  return <code>{flyckVersion}</code>;
}

/**
 * The starter's `dependencies` and `scripts`, as `bun create flyck` writes them: Flyck's own packages at the
 * current release, and Nitro UI, React and TanStack pinned to the exact versions Flyck is tested with.
 */
export function starterDependenciesJson() {
  const dependencies = Object.fromEntries(
    Object.entries(starter.dependencies).map(([name, range]) => [
      name,
      range === "__FLYCK_VERSION__" ? flyckVersion : range,
    ]),
  );
  const { typecheck: _, ...scripts } = starter.scripts;
  return JSON.stringify({ dependencies, scripts }, null, 2);
}

export function StarterDependencies() {
  const code = starterDependenciesJson();
  return <DynamicCodeBlock lang="json" code={code} codeblock={{ title: "package.json" }} />;
}
