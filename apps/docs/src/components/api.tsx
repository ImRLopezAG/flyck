import { TypeTable, type TypeNode } from "fumadocs-ui/components/type-table";
import { Fragment, type ReactNode } from "react";

/**
 * Components of the generated API reference (content/docs/reference, written by scripts/gen-api.ts).
 * The generator passes plain data, so the pages hold no JSX in expressions; doc-comment text is
 * Markdown and is rendered here.
 */

const SOURCE_ROOT = "https://github.com/ImRLopezAG/flyck/blob/main";

/** The kind badge and source link under an export's heading; `path` is relative to the repository root. */
export function ApiMeta({ kind, path, line }: { kind: string; path: string; line?: number }) {
  return (
    <div className="not-prose -mt-2 mb-4 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <span className="rounded-md border bg-fd-muted px-1.5 py-0.5 font-mono font-medium text-fd-muted-foreground">
        {kind}
      </span>
      <a
        href={`${SOURCE_ROOT}/${path}${line === undefined ? "" : `#L${line}`}`}
        className="min-w-0 truncate font-mono text-fd-muted-foreground underline-offset-2 hover:text-fd-foreground hover:underline"
        target="_blank"
        rel="noreferrer"
      >
        {path}
        {line === undefined ? "" : `:${line}`}
      </a>
    </div>
  );
}

/** One row of an {@link ApiTable}: a prop, option or parameter. */
export interface ApiRow {
  name: string;
  /** the short form of the type shown in the row */
  type: string;
  /** the full type, shown when the row is open and it differs from `type` */
  fullType?: string;
  description?: string;
  default?: string;
  required?: boolean;
  deprecated?: boolean;
  returns?: string;
}

/** Fumadocs' `TypeTable` over generated rows. */
export function ApiTable({ id, title, rows }: { id: string; title?: string; rows: ApiRow[] }) {
  const type: Record<string, TypeNode> = {};
  for (const row of rows) {
    type[row.name] = {
      type: <code>{row.type}</code>,
      typeDescription: row.fullType ? <code className="whitespace-pre-wrap">{row.fullType}</code> : undefined,
      description: row.description ? <Markdown text={row.description} /> : undefined,
      default: row.default ? <code>{row.default}</code> : undefined,
      returns: row.returns ? <Markdown text={row.returns} /> : undefined,
      required: row.required ?? false,
      deprecated: row.deprecated,
    };
  }
  return (
    <>
      {title ? <p className="mb-0 text-sm font-medium text-fd-muted-foreground">{inline(title)}</p> : null}
      <TypeTable id={id} type={type} className="mt-2" />
    </>
  );
}

const INLINE =
  /(`+)([\s\S]*?)\1|\{@link(?:code|plain)?\s+([^}\s|]+)(?:[\s|]+([^}]*))?\}|\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|(?<![\w*])\*([^*\s][^*]*)\*(?![\w*])/g;

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > last) out.push(text.slice(last, match.index));
    const [, , code, link, linkText, label, href, strong, em] = match;
    const key = match.index;
    if (code !== undefined) out.push(<code key={key}>{code.trim()}</code>);
    else if (link !== undefined)
      out.push(
        /^https?:/.test(link) ? (
          <a key={key} href={link}>
            {linkText?.trim() || link}
          </a>
        ) : (
          <code key={key}>{linkText?.trim() || link}</code>
        ),
      );
    else if (label !== undefined)
      out.push(
        <a key={key} href={href}>
          {inline(label)}
        </a>,
      );
    else if (strong !== undefined) out.push(<strong key={key}>{inline(strong)}</strong>);
    else if (em !== undefined) out.push(<em key={key}>{inline(em)}</em>);
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** The Markdown of doc comments: paragraphs, lists, fenced code and inline code, links and emphasis. */
export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const parts = text.split(/^(```[^\n]*\n[\s\S]*?\n```)\s*$/m);
  parts.forEach((part, index) => {
    const fence = /^```[^\n]*\n([\s\S]*?)\n```$/.exec(part);
    if (fence) {
      blocks.push(
        <pre key={`${index}`}>
          <code>{fence[1]}</code>
        </pre>,
      );
      return;
    }
    part
      .split(/\n\s*\n/)
      .map((paragraph) => paragraph.trim())
      .filter(Boolean)
      .forEach((paragraph, at) => {
        const key = `${index}-${at}`;
        const lines = paragraph.split("\n");
        if (lines.every((line) => /^\s*[-*] /.test(line) || /^\s{2,}\S/.test(line))) {
          const items = paragraph.split(/^\s*[-*] /m).filter((item) => item.trim());
          blocks.push(
            <ul key={key}>
              {items.map((item, i) => (
                <li key={i}>{inline(item.trim().replace(/\s*\n\s*/g, " "))}</li>
              ))}
            </ul>,
          );
        } else blocks.push(<p key={key}>{inline(paragraph.replace(/\s*\n\s*/g, " "))}</p>);
      });
  });
  return <Fragment>{blocks}</Fragment>;
}
