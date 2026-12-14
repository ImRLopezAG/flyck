import { Copy } from "./ai-common";
import { Button } from "./button";
import { Stack } from "./layout";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "./sheet";
import { useColors } from "./theme";

export type Source = { id: string; title: string; url: string; excerpt?: string };
export type SourcesProps = { sources: readonly Source[]; onOpen?: (url: string) => void };

function destination(value: string) {
  // Reject ambiguous authorities before normalization. Only the parsed URL reaches the app.
  if (
    typeof value !== "string" ||
    value.length > 4096 ||
    !/^https:\/\/[a-z0-9.-]+(?::\d+)?(?:[/?#]|$)/i.test(value) ||
    /[\\\s\p{Cc}\p{Cf}]/u.test(value)
  )
    return;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && url.hostname && !url.username && !url.password) return url;
  } catch {
    return;
  }
}

type Reference = { title: string; url: URL; excerpts: Set<string>; number: number };

export function groupSources(sources: readonly Source[]) {
  const byUrl = new Map<string, Reference>();
  const byId = new Map<string, Reference>();
  for (const source of sources) {
    const url = destination(source?.url);
    if (!url || typeof source.id !== "string" || !source.id || byId.has(source.id)) continue;
    const entry = byUrl.get(url.href) ?? {
      title: typeof source.title === "string" ? source.title.slice(0, 256) : "",
      url,
      excerpts: new Set<string>(),
      number: byUrl.size + 1,
    };
    if (typeof source.excerpt === "string" && source.excerpt) entry.excerpts.add(source.excerpt.slice(0, 1024));
    byUrl.set(url.href, entry);
    byId.set(source.id, entry);
  }
  return { entries: Array.from(byUrl.values()), byId };
}

type CardProps = { entry: Reference; onOpen?: SourcesProps["onOpen"] };

function SourceCard({ entry, onOpen }: CardProps) {
  const c = useColors();
  const { title, url, number, excerpts } = entry;
  return (
    <Stack
      layout={{ padding: 12, borderWidth: 1 }}
      style={{ background: c.card, borderColor: c.border, cornerRadius: 10 }}
    >
      <Copy>{`[${number}] ${url.host}`}</Copy>
      {title && <Copy>{title}</Copy>}
      {Array.from(excerpts).map((text, index) => (
        <Copy muted key={index}>
          {text}
        </Copy>
      ))}
      <Copy muted>{url.href}</Copy>
      {onOpen && (
        <Button
          variant="outline"
          accessibilityLabel={`Open source ${number} on ${url.host}`}
          onPress={() => onOpen(url.href)}
        >
          Open source
        </Button>
      )}
    </Stack>
  );
}

export function CitationLink({ entry, onOpen }: CardProps) {
  return (
    <Sheet>
      <SheetTrigger
        size="xs"
        variant="secondary"
        accessibilityLabel={`View source ${entry.number} on ${entry.url.host}`}
      >{`[${entry.number}]`}</SheetTrigger>
      <SheetContent side="bottom">
        <SheetHeader>
          <SheetTitle>Source</SheetTitle>
        </SheetHeader>
        <SourceCard entry={entry} onOpen={onOpen} />
      </SheetContent>
    </Sheet>
  );
}

export function SourceList({ entries, onOpen }: { entries: Reference[]; onOpen?: SourcesProps["onOpen"] }) {
  if (!entries.length) return <Copy muted>No valid HTTPS links available</Copy>;
  return (
    <Sheet>
      <SheetTrigger variant="outline">{`Sources (${entries.length})`}</SheetTrigger>
      <SheetContent side="bottom">
        <SheetHeader>
          <SheetTitle>Sources</SheetTitle>
        </SheetHeader>
        <Stack layout={{ padding: 16 }}>
          {entries.map((entry) => (
            <SourceCard key={entry.url.href} entry={entry} onOpen={onOpen} />
          ))}
        </Stack>
      </SheetContent>
    </Sheet>
  );
}

export function Sources({ sources, onOpen }: SourcesProps) {
  return <SourceList entries={groupSources(sources).entries} onOpen={onOpen} />;
}
