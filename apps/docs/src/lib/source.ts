import { getCollection } from "astro:content";
import { loader, type LoaderPlugin } from "fumadocs-core/source";
import { lucideIconsPlugin } from "fumadocs-core/source/plugins/lucide-icons";
import { toFumadocsSource } from "@fumadocs/astro/source";
import { createElement, Fragment } from "react";
import { PlatformBadge, type Platform } from "@/components/platform";

/** Marks pages whose frontmatter lists one platform with that platform's badge in the sidebar. */
function platformBadgesPlugin(): LoaderPlugin {
  return {
    name: "flyck:platform-badges",
    transformPageTree: {
      file(node, filePath) {
        if (!filePath) return node;
        const file = this.storage.read(filePath);
        const platforms = file?.format === "page" ? (file.data as { platforms?: Platform[] }).platforms : undefined;
        if (platforms?.length !== 1) return node;
        node.name = createElement(
          Fragment,
          null,
          node.name,
          createElement(
            "span",
            { "data-sidebar-platform": "", className: "shrink-0" },
            createElement(PlatformBadge, { platform: platforms[0]!, size: "sm" }),
          ),
        );
        return node;
      },
    },
  };
}

export const source = loader({
  source: toFumadocsSource(await getCollection("docs"), await getCollection("meta")),
  baseUrl: "/docs",
  // `icon: "Rocket"` in a page's frontmatter or a folder's meta.json renders that lucide icon.
  plugins: [lucideIconsPlugin(), platformBadgesPlugin()],
});
