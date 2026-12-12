import type { APIRoute, GetStaticPaths } from "astro";
import { source } from "@/lib/source";

export const prerender = true;

/**
 * Each docs page as Markdown, for "Copy page" and the AI links: `/llms.mdx/<slug>.md`, and
 * `/llms.mdx/index.md` for the home page. The suffix keeps a folder's page (`examples.md`) apart from
 * the folder of its children (`examples/chat-bench.md`) in the static build.
 */
export const getStaticPaths = (() =>
  source.getPages().map((page) => ({
    params: { slug: `${page.slugs.length === 0 ? "index" : decodeURI(page.slugs.join("/"))}.md` },
    props: { page },
  }))) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ props }) => {
  const { page } = props as { page: ReturnType<typeof source.getPages>[number] };
  const body = await page.data.getText("processed");
  const header = `# ${page.data.title}${page.data.description ? `\n\n${page.data.description}` : ""}\n\n`;
  return new Response(header + body, { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
};
