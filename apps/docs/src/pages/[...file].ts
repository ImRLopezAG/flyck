import type { APIRoute, GetStaticPaths } from "astro";
import { docsLlms } from "@/lib/source";

export const prerender = true;

export const getStaticPaths = (async () =>
  (await docsLlms.files()).map((path) => ({
    params: { file: decodeURI(path.slice(1)) },
    props: { path },
  }))) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ props }) => {
  const response = await docsLlms.serve(props.path);
  if (!response) throw new Error(`Missing Markdown export for ${props.path}`);
  if (props.path === "/llms.txt") {
    const full = new URL("/llms-full.txt", import.meta.env.SITE);
    const index = (await response.text()).replace("\n", `\n\n[All Flyck documentation](${full})\n`);
    return new Response(index, { headers: response.headers });
  }
  return response;
};
