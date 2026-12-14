import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_DOCS_SITE, pageFromMdx, type DocsBundle, type DocsPage } from "./docs-source";
import { clean } from "./safe";

/** Where the build writes the docs, relative to the flyck package folder. */
export const DOCS_BUNDLE_PATH = "dist/docs/pages.json";
const MAX_BUNDLE_BYTES = 64 * 1024 * 1024;
export const MAX_QUERY_LENGTH = 300;
export const DEFAULT_READ_CHARS = 40_000;

/** The flyck package folder this module was loaded from: the installed copy, or the repo's. */
export function flyckPackageFolder(from = fileURLToPath(import.meta.url)): string | undefined {
  for (let folder = dirname(from); ; folder = dirname(folder)) {
    const manifest = join(folder, "package.json");
    if (existsSync(manifest)) {
      try {
        if ((JSON.parse(readFileSync(manifest, "utf8")) as { name?: unknown }).name === "flyck") return folder;
      } catch {
        // Keep walking up past a manifest that is not JSON.
      }
    }
    if (dirname(folder) === folder) return undefined;
  }
}

export function packageVersion(folder = flyckPackageFolder()): string {
  if (folder === undefined) return "unknown";
  try {
    const version = (JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as { version?: unknown }).version;
    return typeof version === "string" ? version : "unknown";
  } catch {
    return "unknown";
  }
}

/** Reads every `.mdx` page under a docs content folder, as the repo checkout has them. */
export function readDocsFolder(folder: string, version: string, site = DEFAULT_DOCS_SITE): DocsBundle {
  const pages: DocsPage[] = [];
  const visit = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile() && entry.name.endsWith(".mdx"))
        pages.push(
          pageFromMdx(relative(folder, path).split(sep).join("/"), readFileSync(path, "utf8"), {
            FlyckVersion: `\`${version}\``,
          }),
        );
    }
  };
  visit(folder);
  return { version, site, pages };
}

function validBundle(value: unknown): value is DocsBundle {
  const bundle = value as DocsBundle;
  return (
    typeof bundle === "object" &&
    bundle !== null &&
    typeof bundle.version === "string" &&
    typeof bundle.site === "string" &&
    Array.isArray(bundle.pages) &&
    bundle.pages.every(
      (page) =>
        typeof page === "object" &&
        page !== null &&
        typeof page.slug === "string" &&
        typeof page.title === "string" &&
        typeof page.description === "string" &&
        typeof page.body === "string",
    )
  );
}

/**
 * The docs for the flyck version these tools ship with: the packaged `dist/docs/pages.json`, else,
 * in a repository checkout, the docs site's content folder read directly.
 */
export function loadDocs(folder = flyckPackageFolder()): DocsBundle | undefined {
  if (folder === undefined) return undefined;
  const bundled = join(folder, DOCS_BUNDLE_PATH);
  if (existsSync(bundled) && statSync(bundled).size <= MAX_BUNDLE_BYTES) {
    try {
      const value = JSON.parse(readFileSync(bundled, "utf8")) as unknown;
      if (validBundle(value)) return value;
    } catch {
      // Fall through to the source folder.
    }
  }
  // A damaged installation must not treat an application's own MDX as official guides.
  if (process.env.FLYCK_PACKAGED === "1") return undefined;
  const source = join(folder, "..", "..", "apps", "docs", "content", "docs");
  return existsSync(source) ? readDocsFolder(source, packageVersion(folder)) : undefined;
}

export interface SearchHit {
  slug: string;
  title: string;
  description: string;
  url: string;
  score: number;
  /** The best matching line, trimmed. */
  excerpt: string;
}

const STOP_WORDS = new Set(
  "a an and are as at be by can do does for from how i in is it my of on or should the to what when where which why with you your".split(
    " ",
  ),
);

export function tokens(query: string): string[] {
  return [
    ...new Set(
      query
        .toLowerCase()
        .slice(0, MAX_QUERY_LENGTH)
        .split(/[^a-z0-9$@_.-]+/)
        .map((token) => token.replace(/^[.-]+|[.-]+$/g, ""))
        .filter((token) => token.length > 1 && !STOP_WORDS.has(token)),
    ),
  ].slice(0, 16);
}

function count(haystack: string, needle: string, cap: number): number {
  let found = 0;
  for (let at = haystack.indexOf(needle); at !== -1 && found < cap; at = haystack.indexOf(needle, at + needle.length))
    found++;
  return found;
}

/** A page's citation URL on the docs site. */
export function pageUrl(bundle: Pick<DocsBundle, "site">, slug: string): string {
  return `${bundle.site.replace(/\/+$/, "")}/docs${slug ? `/${slug}` : ""}`;
}

/**
 * Ranks pages by where the query's words appear: title and path first, then the description,
 * headings and body. Pages missing every word are left out, so no match returns nothing.
 */
export function searchDocs(bundle: DocsBundle, query: string, limit = 8): SearchHit[] {
  const words = tokens(query);
  if (words.length === 0) return [];
  const phrase = query.toLowerCase().trim().slice(0, MAX_QUERY_LENGTH);
  const hits: SearchHit[] = [];
  for (const page of bundle.pages) {
    const title = page.title.toLowerCase();
    const slug = page.slug.toLowerCase();
    const description = page.description.toLowerCase();
    const body = page.body.toLowerCase();
    const headings = page.body
      .split("\n")
      .filter((line) => /^#{1,6}\s/.test(line))
      .join("\n")
      .toLowerCase();
    let score = 0;
    let matched = 0;
    for (const word of words) {
      const here =
        (title.includes(word) ? 10 : 0) +
        (slug.includes(word) ? 6 : 0) +
        (description.includes(word) ? 4 : 0) +
        Math.min(count(headings, word, 3), 3) * 3 +
        Math.min(count(body, word, 20), 20) * 0.5;
      if (here > 0) matched++;
      score += here;
    }
    if (matched === 0) continue;
    // Pages matching more of the words outrank pages repeating one of them.
    score *= matched / words.length;
    if (phrase.length > 3 && (title.includes(phrase) || body.includes(phrase))) score += 8;
    const lines = page.body.split("\n").filter((line) => line.trim() && !/^\s*(?:```|\|\s*-)/.test(line));
    const best = lines
      .map((line) => ({ line, hits: words.filter((word) => line.toLowerCase().includes(word)).length }))
      .sort((a, b) => b.hits - a.hits)[0];
    hits.push({
      slug: page.slug,
      title: clean(page.title),
      description: clean(page.description, 300),
      url: pageUrl(bundle, page.slug),
      score: Math.round(score * 10) / 10,
      excerpt: clean((best && best.hits > 0 ? best.line : (lines[0] ?? "")).trim(), 240),
    });
  }
  return hits
    .sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug))
    .slice(0, Math.max(1, Math.min(limit, 25)));
}

/** `/docs/cli/doctor/`, `cli/doctor.md` or a full docs URL, as the page slug `cli/doctor`. */
export function normalizeSlug(input: string): string {
  let slug = input.trim();
  try {
    if (/^https?:\/\//i.test(slug)) slug = new URL(slug).pathname;
  } catch {
    // Not a URL; read it as a path.
  }
  return slug
    .replace(/[?#].*$/, "")
    .replace(/^\/+/, "")
    .replace(/^docs(?:\/|$)/, "")
    .replace(/(?:\.mdx?|\.txt)$/, "")
    .replace(/\/+$/, "")
    .replace(/\/index$/, "");
}

export interface PageRead {
  slug: string;
  title: string;
  url: string;
  /** The Markdown text from `offset`, at most `maxChars` long. */
  text: string;
  offset: number;
  totalChars: number;
  /** The offset of the next part, when the page continues. */
  nextOffset?: number | undefined;
}

/** One page by slug. Lookup is by name in the bundle, never by file path. */
export function readDoc(
  bundle: DocsBundle,
  slugInput: string,
  offset = 0,
  maxChars = DEFAULT_READ_CHARS,
): PageRead | undefined {
  const slug = normalizeSlug(slugInput);
  const page = bundle.pages.find((entry) => entry.slug === slug);
  if (page === undefined) return undefined;
  const url = pageUrl(bundle, page.slug);
  const full = `# ${page.title}\n\nURL: ${url}\n\n${page.description ? `${page.description}\n\n` : ""}${page.body}\n`;
  const start = Math.max(0, Math.min(Math.floor(offset), full.length));
  const end = Math.min(full.length, start + Math.max(1000, Math.min(maxChars, 200_000)));
  return {
    slug: page.slug,
    title: page.title,
    url,
    text: full.slice(start, end),
    offset: start,
    totalChars: full.length,
    nextOffset: end < full.length ? end : undefined,
  };
}

/** Slugs close to an unknown one, for a helpful miss. */
export function suggestSlugs(bundle: DocsBundle, slugInput: string): string[] {
  const slug = normalizeSlug(slugInput).toLowerCase();
  const last = slug.split("/").at(-1) ?? slug;
  return bundle.pages
    .map((page) => page.slug)
    .filter(
      (candidate) =>
        last.length > 1 && (candidate.includes(last) || last.includes(candidate.split("/").at(-1) || "\0")),
    )
    .slice(0, 5);
}
