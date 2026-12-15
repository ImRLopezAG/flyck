/**
 * Turns the docs site's MDX pages into the plain Markdown the agent tools search and return. It
 * runs at build time to write `dist/docs/pages.json`, and from source in this repository. It
 * never evaluates MDX: components become text or are dropped.
 */

export interface DocsPage {
  /** The page's path under /docs, such as `cli/doctor`; empty for the docs home. */
  slug: string;
  title: string;
  description: string;
  /** The page as Markdown, components rendered as text. */
  body: string;
}

export interface DocsBundle {
  version: string;
  /** The docs site, for citation URLs. */
  site: string;
  pages: DocsPage[];
}

export const DEFAULT_DOCS_SITE = "https://flyck-ashen.vercel.app";

/** `(framework)/routing/index.mdx` to `routing`: groups dropped, `index` names its folder. */
export function slugOf(file: string): string {
  const parts = file
    .replace(/\\/g, "/")
    .replace(/\.mdx?$/, "")
    .split("/")
    .filter((part) => part !== "" && !/^\(.*\)$/.test(part));
  if (parts.at(-1) === "index") parts.pop();
  return parts.join("/");
}

function frontmatter(source: string): { data: Record<string, string>; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source);
  if (!match) return { data: {}, body: source };
  const data: Record<string, string> = {};
  for (const line of match[1]!.split(/\r?\n/)) {
    const field = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (!field) continue;
    let value = field[2]!.trim();
    if (/^".*"$/.test(value)) {
      try {
        value = JSON.parse(value) as string;
      } catch {
        value = value.slice(1, -1);
      }
    } else if (/^'.*'$/.test(value)) value = value.slice(1, -1).replaceAll("''", "'");
    data[field[1]!] = value;
  }
  return { data, body: source.slice(match[0].length) };
}

/** Reads a JSX attribute's value: "text", {"json"}, {123} or {[...]} as JSON when it parses. */
function attribute(tag: string, name: string): unknown {
  const start = new RegExp(`\\s${name}=`).exec(tag);
  if (!start) return undefined;
  let at = start.index + start[0].length;
  const open = tag[at];
  if (open === '"' || open === "'") {
    const end = tag.indexOf(open, at + 1);
    return end === -1 ? undefined : tag.slice(at + 1, end);
  }
  if (open !== "{") return undefined;
  // Balance braces, skipping strings, to find the expression's end.
  let depth = 0;
  let quote: string | undefined;
  const begin = ++at;
  for (let i = at - 1; i < tag.length; i++) {
    const char = tag[i]!;
    if (quote) {
      if (char === "\\") i++;
      else if (char === quote) quote = undefined;
      continue;
    }
    if (char === '"' || char === "'" || char === "`") quote = char;
    else if (char === "{") depth++;
    else if (char === "}" && --depth === 0) {
      try {
        return JSON.parse(tag.slice(begin, i)) as unknown;
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

function cell(value: unknown): string {
  const text = typeof value === "string" ? value : (JSON.stringify(value) ?? "");
  return text.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function apiTable(tag: string): string {
  const rows = attribute(tag, "rows");
  const title = attribute(tag, "title");
  if (!Array.isArray(rows)) return "";
  const lines = [
    `${typeof title === "string" ? `${title}\n\n` : ""}| Name | Type | Required | Default | Description |`,
    "| --- | --- | --- | --- | --- |",
  ];
  for (const row of rows as Record<string, unknown>[]) {
    if (typeof row !== "object" || row === null) continue;
    lines.push(
      `| ${cell(row.name)} | \`${cell(row.fullType ?? row.type).replaceAll("`", "'")}\` | ${row.required ? "yes" : "no"} | ${cell(row.default)} | ${cell(row.description)} |`,
    );
  }
  return lines.join("\n");
}

function component(tag: string, name: string, replacements: Record<string, string>): string {
  if (Object.hasOwn(replacements, name)) return replacements[name]!;
  if (name === "ApiTable" || name === "TypeTable") return apiTable(tag);
  if (name === "ApiMeta") {
    const kind = attribute(tag, "kind");
    const path = attribute(tag, "path");
    return typeof path === "string" ? `${typeof kind === "string" ? `${kind} ` : ""}source: \`${path}\`` : "";
  }
  if (name === "Status") {
    const kind = attribute(tag, "kind");
    return typeof kind === "string" ? `Status: ${kind}` : "";
  }
  if (name === "Callout" || name === "Card" || name === "Step" || name === "Tab") {
    const title = attribute(tag, "title");
    return typeof title === "string" ? `**${title}**` : "";
  }
  return "";
}

/**
 * MDX to Markdown: imports, exports and comments dropped, components outside code fences replaced
 * by text (tables for API rows, titles for callouts) or removed, their children kept.
 */
export function mdxToMarkdown(source: string, replacements: Record<string, string> = {}): string {
  const out: string[] = [];
  let fence: string | undefined;
  const lines = source.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]!;
    const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence !== undefined) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = undefined;
      out.push(line);
      continue;
    }
    if (marker) {
      fence = marker;
      out.push(line);
      continue;
    }
    if (/^(?:import|export)\s/.test(line)) continue;
    // A component tag can span lines: gather until its closing `>` outside braces and strings.
    if (/^\s*<\/?[A-Z]/.test(line)) {
      let tag = line;
      while (!tagComplete(tag) && i + 1 < lines.length) tag += `\n${lines[++i]!}`;
      line = tag;
    }
    line = line.replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
    line = replaceTags(line, replacements);
    out.push(line);
  }
  return out
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function tagComplete(text: string): boolean {
  let depth = 0;
  let quote: string | undefined;
  for (let i = text.search(/</); i < text.length; i++) {
    const char = text[i]!;
    if (quote) {
      if (char === "\\") i++;
      else if (char === quote) quote = undefined;
      continue;
    }
    if (char === '"' || char === "'" || (char === "`" && depth > 0)) quote = char;
    else if (char === "{") depth++;
    else if (char === "}") depth--;
    else if (char === ">" && depth === 0) return true;
  }
  return false;
}

/** Replaces each JSX tag (`<Name ...>`, `<Name ... />`, `</Name>`) outside inline code. */
function replaceTags(line: string, replacements: Record<string, string>): string {
  let result = "";
  let i = 0;
  while (i < line.length) {
    if (line[i] === "`") {
      const end = line.indexOf("`", i + 1);
      if (end !== -1) {
        result += line.slice(i, end + 1);
        i = end + 1;
        continue;
      }
    }
    const open = /^<\/?([A-Z][A-Za-z0-9.]*)/.exec(line.slice(i));
    if (!open) {
      result += line[i++];
      continue;
    }
    let depth = 0;
    let quote: string | undefined;
    let end = -1;
    for (let j = i + 1; j < line.length; j++) {
      const char = line[j]!;
      if (quote) {
        if (char === "\\") j++;
        else if (char === quote) quote = undefined;
        continue;
      }
      if (char === '"' || char === "'" || (char === "`" && depth > 0)) quote = char;
      else if (char === "{") depth++;
      else if (char === "}") depth--;
      else if (char === ">" && depth === 0) {
        end = j;
        break;
      }
    }
    if (end === -1) {
      result += line.slice(i);
      break;
    }
    const tag = line.slice(i, end + 1);
    result += tag.startsWith("</") ? "" : component(tag, open[1]!, replacements);
    i = end + 1;
  }
  return result;
}

/** One page from its MDX source and its path under the docs content folder. */
export function pageFromMdx(file: string, source: string, replacements: Record<string, string> = {}): DocsPage {
  const { data, body } = frontmatter(source);
  const slug = slugOf(file);
  return {
    slug,
    title: data.title ?? (slug.split("/").at(-1) || "Flyck"),
    description: data.description ?? "",
    body: mdxToMarkdown(body, replacements),
  };
}
