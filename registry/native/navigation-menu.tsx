import { Menu, useAdaptiveLayout } from "@flyck/ui";
import { Button } from "./button";
import { Row } from "./layout";
import { useDirectionalLayout } from "./direction";

export type NavigationLink = { id: string; title: string; onPress: () => void; disabled?: boolean };
export type NavigationEntry = NavigationLink | { id: string; title: string; items: readonly NavigationLink[] };

export function NavigationMenu({ items, activeId }: { items: readonly NavigationEntry[]; activeId?: string }) {
  const { expanded } = useAdaptiveLayout();
  const { flexDirection } = useDirectionalLayout();
  return (
    <Row
      layout={{ flexDirection: expanded ? flexDirection : "column", alignItems: "stretch", flexWrap: "wrap", gap: 4 }}
    >
      {items.map((item) => {
        if ("items" in item)
          return (
            <Menu
              key={item.id}
              title={item.title}
              disabled={!item.items.length}
              layout={{ minHeight: 44, alignSelf: "stretch" }}
              items={item.items.map(({ title, onPress, disabled }) => ({ title, onPress, disabled }))}
            />
          );
        const selected = item.id === activeId;
        return (
          <Button
            key={item.id}
            variant={selected ? "secondary" : "ghost"}
            selected={selected}
            onPress={item.onPress}
            disabled={item.disabled}
            layout={{ alignSelf: "stretch" }}
          >
            {item.title}
          </Button>
        );
      })}
    </Row>
  );
}
