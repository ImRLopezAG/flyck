/**
 * The packages that release in lockstep, the changesets `fixed` group in `.changeset/config.json`.
 * They always share one version, which `scripts/check-lockstep.ts` checks on release and
 * `flyck doctor` checks in an app.
 */
export const LOCKSTEP_GROUP = ["flyck", "@flyck/*", "create-flyck"] as const;

export function isLockstepPackage(name: string): boolean {
  return LOCKSTEP_GROUP.some((pattern) =>
    pattern.endsWith("/*") ? name.startsWith(pattern.slice(0, -1)) : name === pattern,
  );
}

export interface LockstepDrift {
  name: string;
  version: string | undefined;
  expected: string;
}

/**
 * The lockstep packages whose version differs from `expected`: flyck's version when it is in the
 * list, else the most common one. Packages outside the group are ignored.
 */
export function lockstepDrift(
  packages: readonly { name: string; version: string | undefined }[],
  expected?: string,
): LockstepDrift[] {
  const members = packages.filter((entry) => isLockstepPackage(entry.name));
  const counts = new Map<string, number>();
  for (const { version } of members) if (version !== undefined) counts.set(version, (counts.get(version) ?? 0) + 1);
  const reference =
    expected ??
    members.find((entry) => entry.name === "flyck")?.version ??
    [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (reference === undefined) return [];
  return members
    .filter((entry) => entry.version !== reference)
    .map((entry) => ({ name: entry.name, version: entry.version, expected: reference }));
}
