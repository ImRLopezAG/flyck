import { getCollection } from "astro:content";
import { loader } from "fumadocs-core/source";
import { lucideIconsPlugin } from "fumadocs-core/source/plugins/lucide-icons";
import { toFumadocsSource } from "@fumadocs/astro/source";

export const source = loader({
  source: toFumadocsSource(await getCollection("docs"), await getCollection("meta")),
  baseUrl: "/docs",
  // `icon: "Rocket"` in a page's frontmatter or a folder's meta.json renders that lucide icon.
  plugins: [lucideIconsPlugin()],
});
