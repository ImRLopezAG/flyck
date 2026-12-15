import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vite-plus/test";
import { flyckPackageFolder, loadDocs, normalizeSlug, readDoc, searchDocs, suggestSlugs } from "./docs";
import { mdxToMarkdown, pageFromMdx, slugOf, type DocsBundle } from "./docs-source";

const bundle: DocsBundle = {
  version: "9.9.9",
  site: "https://docs.example/",
  pages: [
    { slug: "", title: "Flyck", description: "The home page.", body: "Welcome." },
    {
      slug: "cli/doctor",
      title: "doctor",
      description: "Checks the toolchain.",
      body: "## Usage\n\nRun `flyck doctor --deep` to check native builds.\n\n" + "filler ".repeat(3000),
    },
    {
      slug: "routing/deep-links",
      title: "Deep links",
      description: "Open routes from URLs.",
      body: "Universal links and schemes.",
    },
  ],
};

describe("docs source", () => {
  test("slugs drop groups and index", () => {
    expect(slugOf("(framework)/routing/index.mdx")).toBe("routing");
    expect(slugOf("index.mdx")).toBe("");
    expect(slugOf("cli\\doctor.mdx")).toBe("cli/doctor");
  });

  test("MDX becomes Markdown without running anything", () => {
    const markdown = mdxToMarkdown(
      [
        'import { X } from "y";',
        '<Status kind="partial" />',
        '<Callout type="info" title="Heads up">',
        "  Keep this text.",
        "</Callout>",
        '<ApiTable id="t" title="`options`" rows={[{"name":"a|b","type":"string","required":true,"description":"A\\nB"}]} />',
        "{/* hidden */}Shown <FlyckVersion /> and `<Inline />` code.",
        "```tsx",
        "<Keep this={code} />",
        "```",
      ].join("\n"),
      { FlyckVersion: "`1.2.3`" },
    );
    expect(markdown).not.toContain("import");
    expect(markdown).toContain("Status: partial");
    expect(markdown).toContain("**Heads up**");
    expect(markdown).toContain("Keep this text.");
    expect(markdown).toContain("| a\\|b | `string` | yes |  | A B |");
    expect(markdown).toContain("Shown `1.2.3` and `<Inline />` code.");
    expect(markdown).toContain("<Keep this={code} />");
    expect(markdown).not.toContain("hidden");
  });

  test("frontmatter gives title and description", () => {
    const page = pageFromMdx("cli/a.mdx", '---\ntitle: "A: b"\ndescription: It\'s here\n---\n\nBody');
    expect(page).toEqual({ slug: "cli/a", title: "A: b", description: "It's here", body: "Body" });
  });

  test("unbalanced components never hang or throw", () => {
    expect(() => mdxToMarkdown("<Broken attr={{{ \n".repeat(200))).not.toThrow();
    expect(mdxToMarkdown("<ApiTable rows={not json} />")).toBe("");
  });
});

describe("search and read", () => {
  test("ranks by title and cites the site", () => {
    const hits = searchDocs(bundle, "How do I set up deep links?");
    expect(hits[0]).toMatchObject({ slug: "routing/deep-links", url: "https://docs.example/docs/routing/deep-links" });
  });

  test("no evidence means no results", () => {
    expect(searchDocs(bundle, "kubernetes helm chart")).toEqual([]);
    expect(searchDocs(bundle, "the and of ?")).toEqual([]);
    expect(searchDocs(bundle, "")).toEqual([]);
  });

  test("hostile queries stay bounded", () => {
    const start = performance.now();
    searchDocs(bundle, "(a+)+$ ".repeat(10_000));
    searchDocs(bundle, "\u0000\u202e<script>alert(1)</script>");
    expect(performance.now() - start).toBeLessThan(1000);
  });

  test("reads by slug, URL or path and pages long text", () => {
    for (const input of ["cli/doctor", "/docs/cli/doctor/", "https://x.dev/docs/cli/doctor?x#y", "cli/doctor.mdx"])
      expect(readDoc(bundle, input)?.slug).toBe("cli/doctor");
    expect(readDoc(bundle, "")?.title).toBe("Flyck");
    const first = readDoc(bundle, "cli/doctor", 0, 5000)!;
    expect(first.text.startsWith("# doctor\n\nURL: https://docs.example/docs/cli/doctor")).toBe(true);
    expect(first.nextOffset).toBe(5000);
    const second = readDoc(bundle, "cli/doctor", first.nextOffset, 5000)!;
    expect(second.offset).toBe(5000);
    expect(readDoc(bundle, "cli/doctor", 10 ** 9)!.text).toBe("");
  });

  test("lookup is by name, never by file path", () => {
    expect(readDoc(bundle, "../../../../etc/passwd")).toBeUndefined();
    expect(normalizeSlug("../../etc/passwd")).toBe("../../etc/passwd");
    expect(suggestSlugs(bundle, "doctr/doctor")).toEqual(["cli/doctor"]);
  });
});

describe("packaged docs", () => {
  test("load for this checkout's flyck", () => {
    const folder = flyckPackageFolder();
    expect(folder).toBeDefined();
    const docs = loadDocs(folder);
    const hasSource = existsSync(join(folder!, "..", "..", "apps", "docs", "content", "docs"));
    if (!hasSource && !existsSync(join(folder!, "dist", "docs", "pages.json"))) return;
    expect(docs?.pages.length).toBeGreaterThan(50);
    expect(docs?.pages.some((page) => page.slug === "cli")).toBe(true);
    expect(searchDocs(docs!, "doctor")[0]?.url).toContain("/docs/cli/doctor");
    for (const page of docs!.pages) expect(page.body).not.toContain("<ApiTable");
  });
});
