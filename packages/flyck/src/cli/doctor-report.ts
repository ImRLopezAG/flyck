/** How one doctor check came out. `skip` means it doesn't apply here, such as iOS checks off macOS. */
export type CheckStatus = "pass" | "warn" | "fail" | "skip";

export interface Check {
  /** Stable id for CI, such as `toolchain.xcode` or `native.stale`. */
  id: string;
  group: CheckGroup;
  status: CheckStatus;
  /** One line that says what was found. */
  message: string;
  /** The exact command (or edit) that fixes it, for warn and fail. */
  fix?: string;
  /** Items the message lists, one per line. */
  details?: string[];
}

export type CheckGroup = "toolchain" | "native build" | "versions" | "app config" | "native files";

export const groups: readonly CheckGroup[] = ["toolchain", "native build", "versions", "app config", "native files"];

export const check = (
  id: string,
  group: CheckGroup,
  status: CheckStatus,
  message: string,
  fix?: string,
  details?: string[],
): Check => ({
  id,
  group,
  status,
  message,
  ...(fix === undefined ? {} : { fix }),
  ...(details === undefined || details.length === 0 ? {} : { details }),
});

export function exitCode(checks: readonly Check[]): number {
  return checks.some((entry) => entry.status === "fail") ? 1 : 0;
}

export function summary(checks: readonly Check[]) {
  const count = (status: CheckStatus) => checks.filter((entry) => entry.status === status).length;
  return { pass: count("pass"), warn: count("warn"), fail: count("fail"), skip: count("skip") };
}

/** The report as text: one line per check, grouped, with each fix indented under its line. */
export function formatChecks(checks: readonly Check[]): string {
  const lines = ["flyck doctor"];
  for (const group of groups) {
    const entries = checks.filter((entry) => entry.group === group);
    if (entries.length === 0) continue;
    lines.push("", `${group[0]!.toUpperCase()}${group.slice(1)}`);
    for (const entry of entries) {
      lines.push(`  ${entry.status.padEnd(4)}  ${entry.message}`);
      for (const detail of entry.details ?? []) lines.push(`          ${detail}`);
      if (entry.fix !== undefined && entry.status !== "pass") lines.push(`        fix: ${entry.fix}`);
    }
  }
  const { pass, warn, fail, skip } = summary(checks);
  lines.push(
    "",
    `${fail === 0 ? "No failures" : `${fail} failed`}: ${pass} passed, ${warn} warned${skip === 0 ? "" : `, ${skip} skipped`}.`,
  );
  return lines.join("\n");
}

/** The report as JSON for CI. `ok` is false exactly when doctor exits 1. */
export function jsonChecks(checks: readonly Check[]): string {
  return JSON.stringify({ ok: exitCode(checks) === 0, summary: summary(checks), checks }, null, 2);
}
