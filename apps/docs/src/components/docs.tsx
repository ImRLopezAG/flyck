import { AskDocs } from "@/components/ask-docs";
import { type SerializedPageTree, useFumadocsLoader } from "fumadocs-core/source/client";
import type { TOCItemType } from "fumadocs-core/toc";
import { DocsLayout } from "fumadocs-ui/layouts/spacious";
import {
  DocsDescription,
  DocsPage,
  DocsTitle,
  MarkdownCopyButton,
  ViewOptionsPopover,
} from "fumadocs-ui/layouts/spacious/page";
import { History, Package } from "lucide-react";
import { Provider, type ProviderProps } from "@/components/provider";
import { GitHubIcon, PlatformBadge, type Platform } from "@/components/platform";
import type { PageLinks } from "@/lib/packages";
import { baseOptions } from "@/lib/layout.shared";

export interface DocsProps extends ProviderProps {
  tree: SerializedPageTree;
  title: string;
  description?: string;
  toc: TOCItemType[];
  /** the page as Markdown, served by src/pages/llms.mdx */
  markdownUrl: string;
  /** the page's source file on GitHub */
  githubUrl: string;
  /** the platforms the page's component or package exists on, as badges under the title */
  platforms?: Platform[];
  /** GitHub, npm and changelog links under the title, from the page's `package` and `source` */
  links?: PageLinks;
}

const linkClass =
  "inline-flex items-center gap-1.5 text-fd-muted-foreground transition-colors hover:text-fd-foreground [&_svg]:size-3.5";

/**
 * The top of a page, in the style of Expo's SDK pages: the title and description, the platform
 * badges, then the GitHub, npm and changelog links with the Copy page actions on the right.
 */
function PageHeader({
  title,
  description,
  platforms = [],
  links = {},
  markdownUrl,
  githubUrl,
}: Pick<DocsProps, "title" | "description" | "platforms" | "links" | "markdownUrl" | "githubUrl">) {
  const items = [
    links.github && { href: links.github, label: "GitHub", icon: <GitHubIcon /> },
    links.npm && { href: links.npm, label: "npm", icon: <Package aria-hidden /> },
    links.changelog && { href: links.changelog, label: "Changelog", icon: <History aria-hidden /> },
  ].filter((item) => !!item);
  return (
    <>
      <DocsTitle>{title}</DocsTitle>
      <DocsDescription className="mb-0">{description}</DocsDescription>
      {platforms.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Platforms">
          {platforms.map((platform) => (
            <PlatformBadge key={platform} platform={platform} />
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b pb-6">
        {items.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            {items.map((item) => (
              <a key={item.label} href={item.href} target="_blank" rel="noreferrer" className={linkClass}>
                {item.icon}
                {item.label}
              </a>
            ))}
          </div>
        )}
        <div className="ms-auto flex items-center gap-2">
          <MarkdownCopyButton markdownUrl={markdownUrl} />
          <ViewOptionsPopover markdownUrl={markdownUrl} githubUrl={githubUrl} />
        </div>
      </div>
    </>
  );
}

/** The React island of docs pages; the rendered MDX is passed as children. */
export function Docs({
  tree,
  title,
  description,
  toc,
  markdownUrl,
  githubUrl,
  platforms,
  links,
  children,
  ...props
}: DocsProps) {
  const data = useFumadocsLoader({ tree });
  return (
    <Provider {...props}>
      <DocsLayout {...baseOptions()} tree={data.tree}>
        <DocsPage toc={toc}>
          <PageHeader
            title={title}
            description={description}
            platforms={platforms}
            links={links}
            markdownUrl={markdownUrl}
            githubUrl={githubUrl}
          />
          <AskDocs key={markdownUrl} />
          {children}
        </DocsPage>
      </DocsLayout>
    </Provider>
  );
}
