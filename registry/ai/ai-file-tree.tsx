import { useMemo, useState } from "react";
import { List } from "@flyck/ui";
import { Button } from "./button";
import { Copy } from "./ai-common";
import { useColors } from "./theme";

export interface FileNode {
  id: string;
  name: string;
  children?: readonly FileNode[];
}

type Entry = { node: FileNode; depth: number };

// Walk iteratively so deeply nested directories cannot exhaust the call stack.
function visibleEntries(nodes: readonly FileNode[], expanded: ReadonlySet<string>) {
  const stack: Entry[] = [];
  const rows: Entry[] = [];
  const seen = new Set<string>();
  function push(items: readonly FileNode[], depth: number) {
    for (let i = items.length - 1; i >= 0; i--) stack.push({ node: items[i]!, depth });
  }
  push(nodes, 0);
  while (stack.length) {
    const entry = stack.pop()!;
    const { node, depth } = entry;
    if (seen.has(node.id)) continue;
    seen.add(node.id);
    rows.push(entry);
    if (node.children && expanded.has(node.id)) push(node.children, depth + 1);
  }
  return rows;
}

export function FileTree({
  nodes,
  height = 320,
  selectedId,
  onSelect,
  defaultExpanded = [],
}: {
  nodes: readonly FileNode[];
  height?: number;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  defaultExpanded?: readonly string[];
}) {
  const [expanded, setExpanded] = useState(() => new Set(defaultExpanded));
  const [local, setLocal] = useState<string>();
  const active = selectedId === undefined ? local : selectedId;
  const rows = useMemo(() => visibleEntries(nodes, expanded), [nodes, expanded]);
  const colors = useColors();
  const presentation = useMemo(() => ({ active, colors, onSelect }), [active, colors, onSelect]);
  return (
    <List<Entry>
      layout={{ flex: 0, height, minHeight: height, maxHeight: height }}
      data={rows}
      extraData={presentation}
      keyExtractor={(row) => row.node.id}
      ListEmptyComponent={<Copy muted>No files</Copy>}
      renderItem={({ item: { node, depth } }) => {
        const open = expanded.has(node.id);
        const kind = node.children ? `folder, ${open ? "expanded" : "collapsed"}` : "file";
        const selected = active === node.id;
        return (
          <Button
            key={node.id}
            variant="ghost"
            selected={selected}
            style={{ background: selected ? colors.accent : colors.background }}
            layout={{ width: "100%", justifyContent: "flex-start", paddingLeft: 8 + 12 * Math.min(depth, 8) }}
            accessibilityLabel={`${node.name}, ${kind}, level ${depth + 1}`}
            onPress={() => {
              if (node.children) {
                setExpanded((prev) => {
                  const next = new Set(prev);
                  if (next.has(node.id)) next.delete(node.id);
                  else next.add(node.id);
                  return next;
                });
              } else {
                if (selectedId === undefined) setLocal(node.id);
                onSelect?.(node.id);
              }
            }}
          >
            {`${node.children ? (open ? "▾ " : "▸ ") : ""}${node.name}`}
          </Button>
        );
      }}
    />
  );
}
