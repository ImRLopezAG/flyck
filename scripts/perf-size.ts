import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

export function eventBase(event: string, prBase?: string, before?: string) {
  if (event === "workflow_dispatch" || event === "schedule") return null;
  const sha = event === "pull_request" ? prBase : event === "push" ? before : undefined;
  if (event === "push" && sha === "0".repeat(40)) return null; // New branch.
  if (!sha || !/^[a-f0-9]{40}$/.test(sha) || /^0+$/.test(sha)) throw new Error(`Invalid base for ${event}`);
  return sha;
}

// Include shared chunks once, excluding declarations and source maps.
function javascriptBytes(dist: string) {
  const files = readdirSync(dist, { recursive: true, encoding: "utf8" }).filter((file) => /\.[cm]?js$/.test(file));
  for (const entry of ["index.js", "entry/index.js", "kit/index.js", "cli/index.js"]) {
    if (!files.includes(entry)) throw new Error(`Missing ${dist}/${entry}`);
  }
  return files.reduce((sum, file) => {
    const path = join(dist, file);
    const stat = statSync(path);
    if (!stat.isFile() || !stat.size) throw new Error(`Invalid output: ${path}`);
    return sum + stat.size;
  }, 0);
}

export function compareSize(base: string, next: string) {
  const baselineBytes = javascriptBytes(base);
  const candidateBytes = javascriptBytes(next);
  const limitBytes = Math.floor((baselineBytes * 105) / 100);
  return { baselineBytes, candidateBytes, limitBytes, regression: candidateBytes > limitBytes };
}

if (import.meta.main) {
  const [base, next] = process.argv.slice(2);
  if (base === "--base") {
    const { GITHUB_EVENT_NAME, PR_BASE, PUSH_BEFORE } = process.env;
    console.log(eventBase(GITHUB_EVENT_NAME ?? "", PR_BASE, PUSH_BEFORE) ?? "");
  } else {
    if (!base || !next) throw new Error("Expected baseline and candidate dist directories");
    const result = compareSize(base, next);
    console.log(JSON.stringify(result));
    if (result.regression) process.exitCode = 1;
  }
}
