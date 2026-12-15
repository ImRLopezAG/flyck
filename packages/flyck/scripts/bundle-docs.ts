/**
 * Writes dist/docs/pages.json: the docs site's pages as Markdown, for `flyck ai` and `flyck/mcp`
 * to search in an installed package. Runs after `vp pack`, which empties dist/.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DOCS_BUNDLE_PATH, packageVersion, readDocsFolder } from "../src/mcp/docs";
import { DEFAULT_DOCS_SITE } from "../src/mcp/docs-source";

const folder = dirname(dirname(fileURLToPath(import.meta.url)));
const source = join(folder, "..", "..", "apps", "docs", "content", "docs");
const site = new URL(process.env.FLYCK_DOCS_SITE_URL || DEFAULT_DOCS_SITE);
if (!["https:", "http:"].includes(site.protocol) || site.username || site.password || site.search || site.hash)
  throw new Error("Expected a public Flyck docs site URL without credentials, query or fragment.");
const bundle = readDocsFolder(source, packageVersion(folder), site.origin);
if (bundle.pages.length === 0) throw new Error(`No docs pages under ${source}.`);
const target = join(folder, DOCS_BUNDLE_PATH);
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, JSON.stringify(bundle));
console.log(`Docs: ${bundle.pages.length} pages for flyck ${bundle.version} in ${DOCS_BUNDLE_PATH}.`);
