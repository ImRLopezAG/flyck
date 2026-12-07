import { File as BaseFile, Files, Folder as BaseFolder } from "fumadocs-ui/components/files";
import type { ReactNode } from "react";

/** Puts a muted note after a tree entry's name, in place of a `# comment` in a text tree. */
function label(name: string, note?: string): string {
  if (!note) return name;
  const node: ReactNode = (
    <span className="flex min-w-0 flex-1 items-baseline gap-3">
      <span>{name}</span>
      <span className="truncate text-xs text-fd-muted-foreground">{note}</span>
    </span>
  );
  // Fumadocs types `name` as a string but renders it as a React node.
  return node as unknown as string;
}

export function File({ name, note, ...props }: { name: string; note?: string; icon?: ReactNode }) {
  return <BaseFile name={label(name, note)} {...props} />;
}

export function Folder({
  name,
  note,
  ...props
}: {
  name: string;
  note?: string;
  defaultOpen?: boolean;
  children?: ReactNode;
}) {
  return <BaseFolder name={label(name, note)} {...props} />;
}

export { Files };
