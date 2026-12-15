import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const dist = join(import.meta.dirname, "../dist");
const read = (path: string) => readFileSync(join(dist, decodeURI(path)), "utf8");
assert(read("/docs/index.html").includes('href="/docs/llms"'), "Missing LLMs link in the Framework sidebar");
const guide = read("/docs/llms/index.html");
assert(guide.includes('href="/llms.txt"'), "Missing llms.txt link in the LLMs guide");
const index = read("/llms.txt");
const full = read("/llms-full.txt");
assert.match(index, /^# Flyck\n/);
const links = new Set(Array.from(index.matchAll(/\]\((https?:\/\/[^)]+)\)/g), ([, url]) => new URL(url!).pathname));
for (const section of ["", "/docs", "/docs/cli", "/docs/ui", "/docs/reference"]) {
  const path = section + "/llms-full.txt";
  assert(guide.includes(`href="${path}"`), `Missing LLMs guide link to ${path}`);
  assert(links.has(path), `Missing index link to ${path}`);
  assert.match(read(path), /^# .+\n\nURL: https?:\/\//);
}

const pages = new Set(Array.from(full.matchAll(/^URL: (https?:\/\/\S+)$/gm), ([, url]) => new URL(url!).pathname));
const answers: { url: string; markdown: string }[] = JSON.parse(read("/api/answers.json"));
assert.equal(answers.length, pages.size);
assert.equal(new Set(answers.map((page) => page.url)).size, pages.size);
for (const { url, markdown } of answers) {
  assert(pages.has(url), `Unknown answer citation ${url}`);
  assert.equal(markdown, read(url + ".md"), `Stale answer passage for ${url}`);
}
const legacy = readdirSync(join(dist, "llms.mdx"), { recursive: true, encoding: "utf8" }).filter((file) =>
  file.endsWith(".md"),
);
assert(legacy.length > 0);
assert.equal(pages.size, legacy.length, "Full export should include every page");
for (const file of legacy) {
  const path = file === "index.md" ? "/docs.md" : "/docs/" + file;
  assert(links.has(path), `Missing Markdown link to ${path}`);
  assert(pages.has(path.slice(0, -3)), `Missing full text for ${path}`);
  assert.equal(read(path), read("/llms.mdx/" + file), `Stale Markdown alias for ${path}`);
}
assert.doesNotMatch(full, /<(FlyckVersion|StarterDependencies)\s*\/>/);
console.log(`Verified ${pages.size} Markdown pages, legacy URLs and full documentation exports.`);
