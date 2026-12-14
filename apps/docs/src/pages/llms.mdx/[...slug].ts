import type { APIRoute, GetStaticPaths } from "astro";
import { docsLlms, source } from "@/lib/source";

export const prerender = true;

// Keep previously shared Markdown URLs working.
export const getStaticPaths = (() =>
  source.getPages().map((page) => ({
    params: { slug: `${page.slugs.length === 0 ? "index" : decodeURI(page.slugs.join("/"))}.md` },
    props: { page },
  }))) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ props }) => {
  const { page } = props as { page: ReturnType<typeof source.getPages>[number] };
  return new Response(await docsLlms.page(page), { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
};
