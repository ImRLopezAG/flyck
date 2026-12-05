/** A duration in milliseconds, or a string such as `'30s'`, `'5m'` or `'1h'`. */
export type Duration = number | `${number}${"ms" | "s" | "m" | "h"}`;

const UNITS = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 } as const;

/** `duration` in milliseconds. Throws on a string it cannot read, so a typo never disables the lock. */
export function toMilliseconds(duration: Duration): number {
  if (typeof duration === "number") {
    if (!Number.isFinite(duration) || duration < 0) throw new Error(`nitro-router: "${duration}" is not a duration.`);
    return duration;
  }
  const match = /^(\d+(?:\.\d+)?)(ms|s|m|h)$/.exec(duration.trim());
  if (match === null)
    throw new Error(`nitro-router: "${duration}" is not a duration; use a form such as "30s" or "5m".`);
  return Number(match[1]) * UNITS[match[2] as keyof typeof UNITS];
}
