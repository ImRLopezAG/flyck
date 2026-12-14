import { useAdaptiveLayout } from "@flyck/ui";
import { DropdownMenu, type DropdownMenuProps } from "./dropdown-menu";
import { Row } from "./layout";
import { useColors } from "./theme";

export function Menubar({
  menus,
  overflowTitle = "Menu",
}: {
  menus: readonly DropdownMenuProps[];
  overflowTitle?: string;
}) {
  const { expanded } = useAdaptiveLayout();
  const colors = useColors();
  return (
    <Row
      layout={{ padding: 4, gap: 4, borderWidth: 1, flexWrap: "wrap" }}
      style={{ background: colors.background, borderColor: colors.border, cornerRadius: 10 }}
    >
      {expanded ? (
        menus.map((menu) => <DropdownMenu key={menu.title} {...menu} />)
      ) : (
        <DropdownMenu
          title={overflowTitle}
          items={menus.flatMap((menu) =>
            menu.items.map((item) => ({
              ...item,
              title: `${menu.title} · ${item.title}`,
              disabled: menu.disabled || item.disabled,
            })),
          )}
        />
      )}
    </Row>
  );
}
