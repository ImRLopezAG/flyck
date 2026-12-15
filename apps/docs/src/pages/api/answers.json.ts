import type { APIRoute } from "astro";
import { docsLlms, source } from "@/lib/source";

export const prerender = true;

export const GET: APIRoute = async () =>
  Response.json(
    await Promise.all(
      source.getPages().map(async (page) => ({
        title: page.data.title,
        url: page.url,
        markdown: await docsLlms.page(page),
      })),
    ),
  );
