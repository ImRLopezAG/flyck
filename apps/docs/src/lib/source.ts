import { getCollection } from "astro:content";
import { llms, loader, type LoaderPlugin } from "fumadocs-core/source";
import { lucideIconsPlugin } from "fumadocs-core/source/plugins/lucide-icons";
import { toFumadocsSource } from "@fumadocs/astro/source";
import { createElement, Fragment } from "react";
import { flyckVersion, starterDependenciesJson } from "@/components/versions";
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

const absoluteUrl = (url: string) => new URL(url, import.meta.env.SITE).href;

export const docsLlms = llms(source, {
  renderUrl: (node) => absoluteUrl(node.url),
  async renderPage(page) {
    const body = (await page.data.getText("processed"))
      .replaceAll("<FlyckVersion />", "`" + flyckVersion + "`")
      .replaceAll("<StarterDependencies />", "```json\n" + starterDependenciesJson() + "\n```");
    return `# ${page.data.title}\n\nURL: ${absoluteUrl(page.url)}\n\n${page.data.description ?? ""}\n\n${body}`;
  },
});
