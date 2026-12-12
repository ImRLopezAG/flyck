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
import { FileCode, Package } from "lucide-react";
import { Provider, type ProviderProps } from "@/components/provider";
import { PlatformBadge, type Platform } from "@/components/platform";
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
  /** the platforms a component exists on, as badges under the title */
  platforms?: Platform[];
  /** links under the title: the component's source and its npm packages */
  links?: PageLink[];
}

export interface PageLink {
  kind: "source" | "npm";
  label: string;
  href: string;
}

/** The platform badges and source and npm links of a component page, under its description. */
function PageMeta({ platforms = [], links = [] }: { platforms?: Platform[]; links?: PageLink[] }) {
  if (platforms.length === 0 && links.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {platforms.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Platforms">
          {platforms.map((platform) => (
            <PlatformBadge key={platform} platform={platform} />
          ))}
        </div>
      )}
      {links.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {links.map((link) => {
            const Icon = link.kind === "source" ? FileCode : Package;
            return (
              <a
                key={link.href}
                href={link.href}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-fd-muted-foreground transition-colors hover:text-fd-foreground"
              >
                <Icon className="size-3.5" aria-hidden />
                {link.label}
              </a>
            );
          })}
        </div>
      )}
    </div>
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
          <DocsTitle>{title}</DocsTitle>
          <DocsDescription className="mb-0">{description}</DocsDescription>
          <PageMeta platforms={platforms} links={links} />
          <div className="flex flex-row flex-wrap items-center gap-2 border-b pb-6">
            <MarkdownCopyButton markdownUrl={markdownUrl} />
            <ViewOptionsPopover markdownUrl={markdownUrl} githubUrl={githubUrl} />
          </div>
          {children}
        </DocsPage>
      </DocsLayout>
    </Provider>
  );
}
