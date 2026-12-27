/** The numeric parts of a version such as `v24.1.0`, `17.0.21.1` or `6.4`, or undefined. */
export function versionParts(version: string): number[] | undefined {
  const match = /^v?(\d+(?:\.\d+)*)/.exec(version.trim());
  return match === null ? undefined : match[1]!.split(".").map(Number);
}

/** Compares numerically, treating missing parts as 0: `6.4` equals `6.4.0`. */
export function compareVersions(a: string, b: string): number {
  const left = versionParts(a) ?? [];
  const right = versionParts(b) ?? [];
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return Math.sign(difference);
  }
  return 0;
}

/**
 * Whether `version` satisfies an npm-style range: `||` alternatives of space-separated comparators,
 * each `>=`, `>`, `<=`, `<`, `=`, `^`, `~`, an exact version or a partial one (`24`, `24.x`).
 * Prerelease tags are ignored. An unparsable comparator never matches.
 */
export function satisfies(version: string, range: string): boolean {
  return range.split("||").some((alternative) =>
    alternative
      .trim()
      .split(/\s+/)
      .filter((part) => part !== "")
      .every((comparator) => matches(version, comparator)),
  );
}

function matches(version: string, comparator: string): boolean {
  if (comparator === "*" || comparator === "x") return true;
  // The whole comparator must parse; only prerelease and build suffixes may follow the version.
  const match =
    /^(>=|<=|>|<|=|\^|~)?v?(\d+(?:\.(?:\d+|x|\*))*)(?:-[\dA-Za-z-]+(?:\.[\dA-Za-z-]+)*)?(?:\+[\dA-Za-z-]+(?:\.[\dA-Za-z-]+)*)?$/.exec(
      comparator,
    );
  if (match === null) return false;
  const operator = match[1] ?? "";
  const parts = match[2]!.split(".").filter((part) => part !== "x" && part !== "*");
  const base = parts.join(".");
  const order = compareVersions(version, base);
  const [major = 0, minor = 0, patch = 0] = parts.map(Number);
  const actual = versionParts(version) ?? [];
  switch (operator) {
    case ">=":
      return order >= 0;
    case ">":
      return order > 0;
    case "<=":
      return order <= 0;
    case "<":
      return order < 0;
    case "^":
      // ^0.x pins the minor and ^0.0.x the patch, as npm does.
      return (
        order >= 0 &&
        actual[0] === major &&
        (major !== 0 || parts.length < 2 || actual[1] === minor) &&
        (major !== 0 || minor !== 0 || parts.length < 3 || actual[2] === patch)
      );
    case "~":
      return order >= 0 && actual[0] === major && (parts.length < 2 || actual[1] === minor);
    default:
      // An exact or partial version matches every version that starts with its parts.
      return parts.every((part, index) => actual[index] === Number(part));
  }
}
