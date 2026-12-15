import { join } from "node:path";
import { parseArgs } from "node:util";
import { flyckPackageFolder, loadDocs, packageVersion, readDoc, searchDocs, suggestSlugs } from "../mcp/docs";
import { Project } from "../mcp/project";
import { serveStdio } from "../mcp/server";

/**
 * `flyck ai`: the agent tools from the command line, and the launcher for the local MCP server.
 * Everything is read-only and bound to the folder it runs in; nothing here imports installed
 * plugins or needs credentials.
 */

export const aiUsage = `Usage: flyck ai <command>

Read-only tools for coding agents, bound to this folder. Nothing is run or sent anywhere.

Commands:
  mcp [--root <dir>]    Serve the tools over stdio (Model Context Protocol) for an agent.
  context [--json]    Print a Markdown brief of the project, its routes and diagnostics.
  inspect    Print the package, Flyck dependency versions and plugin options as JSON.
  routes [--json]    List file-based routes.
  diagnostics [--json]    List problems found without running anything; exits 1 on an error.
  search <query> [--limit <n>] [--json]    Search the docs for this Flyck version.
  read <slug> [--offset <n>] [--json]    Print one docs page as Markdown.
  config    Print the MCP server entry for Claude Code and Codex.`;

export interface Io {
  out(text: string): void;
  err(text: string): void;
}
const processIo: Io = {
  out: (text) => process.stdout.write(`${text}\n`),
  err: (text) => process.stderr.write(`${text}\n`),
};

const integer = (value: string | undefined, name: string, min: number, max: number) => {
  if (value === undefined) return undefined;
  if (!/^\d{1,9}$/.test(value) || Number(value) < min || Number(value) > max)
    throw new Error(`flyck ai: --${name} must be an integer from ${min} to ${max}.`);
  return Number(value);
};

export async function ai(root: string, argv: readonly string[], io: Io = processIo): Promise<number> {
  const [command, ...rest] = argv;
  if (command === undefined || command === "--help" || command === "-h" || command === "help") {
    io.out(aiUsage);
    return command === undefined ? 1 : 0;
  }
  if (rest.includes("--help") || rest.includes("-h")) {
    io.out(aiUsage);
    return 0;
  }
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    strict: true,
    options: {
      json: { type: "boolean" },
      limit: { type: "string" },
      offset: { type: "string" },
      root: { type: "string" },
    },
  });
  const allowed: Record<string, readonly string[]> = {
    mcp: ["root"],
    context: ["json"],
    inspect: ["json"],
    routes: ["json"],
    diagnostics: ["json"],
    search: ["json", "limit"],
    read: ["json", "offset"],
    config: ["json"],
  };
  if (!Object.hasOwn(allowed, command)) {
    io.err(`flyck ai: unknown command "${command.replace(/[^\x20-\x7e]/g, "?").slice(0, 40)}".\n\n${aiUsage}`);
    return 1;
  }
  for (const name of Object.keys(values))
    if (!allowed[command]!.includes(name)) throw new Error(`flyck ai ${command}: --${name} is not an option here.`);
  const takesText = command === "search" || command === "read";
  if (!takesText && positionals.length > 0) throw new Error(`flyck ai ${command}: unexpected argument.`);
  const json = values.json === true;
  const print = (data: unknown) => io.out(JSON.stringify(data, null, json ? undefined : 2));

  if (command === "mcp") {
    await serveStdio({ root: values.root ?? root });
    return 0;
  }
  if (command === "config") {
    const folder = flyckPackageFolder();
    if (!folder) throw new Error("flyck ai: cannot locate the installed CLI.");
    const entry = { command: process.execPath, args: [join(folder, "dist/cli/index.js"), "ai", "mcp", "--root", root] };
    if (json) print({ mcpServers: { flyck: entry } });
    else
      io.out(
        [
          "Claude Code (.mcp.json in the app folder):",
          JSON.stringify({ mcpServers: { flyck: entry } }, null, 2),
          "",
          "Codex (.codex/config.toml in the trusted app folder):",
          "[mcp_servers.flyck]",
          `command = ${JSON.stringify(entry.command)}`,
          `args = ${JSON.stringify(entry.args)}`,
        ].join("\n"),
      );
    return 0;
  }
  if (takesText) {
    const docs = loadDocs();
    if (docs === undefined) throw new Error("flyck ai: the docs are not packaged with this installation.");
    if (command === "search") {
      const query = positionals.join(" ").trim();
      if (query === "") throw new Error("flyck ai search: give a query, such as flyck ai search deep links.");
      const hits = searchDocs(docs, query, integer(values.limit, "limit", 1, 25) ?? 8);
      if (json) print({ version: docs.version, query, hits });
      else if (hits.length === 0) io.out("No docs page matches. The Flyck docs may not cover this.");
      else io.out(hits.map((hit) => `${hit.title}  ${hit.url}\n  ${hit.excerpt}`).join("\n\n"));
      return 0;
    }
    if (positionals.length !== 1) throw new Error("flyck ai read: give one page slug, such as cli/doctor.");
    const page = readDoc(docs, positionals[0]!, integer(values.offset, "offset", 0, 100_000_000) ?? 0);
    if (page === undefined) {
      const near = suggestSlugs(docs, positionals[0]!);
      io.err(`flyck ai read: no page has that slug.${near.length ? ` Close matches: ${near.join(", ")}.` : ""}`);
      return 1;
    }
    if (json) print(page);
    else
      io.out(
        page.nextOffset === undefined ? page.text : `${page.text}\n\n[Continue with --offset ${page.nextOffset}.]`,
      );
    return 0;
  }

  const project = new Project(root, packageVersion());
  if (command === "context") {
    if (json) print({ context: project.context() });
    else io.out(project.context().trimEnd());
    return 0;
  }
  if (command === "inspect") {
    print(project.inspect());
    return 0;
  }
  if (command === "routes") {
    const scan = project.routes();
    if (json) print(scan);
    else if (scan.routes.length === 0) io.out("No routes found.");
    else
      io.out(
        scan.routes
          .map((route) => `${route.path.padEnd(32)} ${route.kind.padEnd(6)} ${route.files.join(", ")}`)
          .join("\n"),
      );
    return 0;
  }
  const diagnostics = project.diagnostics();
  if (json) print({ diagnostics });
  else if (diagnostics.length === 0) io.out("No problems found.");
  else
    io.out(
      diagnostics
        .map(
          (entry) =>
            `${entry.level.padEnd(7)} ${entry.id}: ${entry.message}${entry.fix ? `\n        fix: ${entry.fix}` : ""}`,
        )
        .join("\n"),
    );
  return diagnostics.some((entry) => entry.level === "error") ? 1 : 0;
}
