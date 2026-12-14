import { Menu, type MenuItem } from "@flyck/ui";
import { useColors } from "./theme";

export type DropdownMenuItem = MenuItem & { checked?: boolean };
export type DropdownMenuProps = { title: string; items: readonly DropdownMenuItem[]; disabled?: boolean };

// The native action descriptor has no checked field. Keep the choice visible in both menus.
export function menuActions(items: readonly DropdownMenuItem[]) {
  return items.map(({ checked, ...item }) =>
    checked === undefined ? item : { ...item, title: `${checked ? "☑" : "☐"} ${item.title}` },
  );
}

export function DropdownMenu({ title, items, disabled }: DropdownMenuProps) {
  const colors = useColors();
  return (
    <Menu
      title={title}
      items={menuActions(items)}
      disabled={disabled || !items.length}
      ios={{ variant: "plain" }}
      android={{ variant: "text" }}
      layout={{ minHeight: 44, minWidth: 44, flexShrink: 1 }}
      style={{ background: colors.background, cornerRadius: 8 }}
    />
  );
}
