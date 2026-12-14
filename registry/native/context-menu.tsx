import { ContextMenu as NativeContextMenu } from "@flyck/ui";
import type { ReactNode } from "react";
import { DropdownMenu, menuActions, type DropdownMenuItem } from "./dropdown-menu";
import { Row } from "./layout";

export function ContextMenu({
  children,
  items,
  title = "Actions",
}: {
  children: ReactNode;
  items: readonly DropdownMenuItem[];
  title?: string;
}) {
  return (
    <Row>
      <NativeContextMenu layout={{ flex: 1 }} items={menuActions(items)}>
        {children}
      </NativeContextMenu>
      <DropdownMenu title={title} items={items} />
    </Row>
  );
}
