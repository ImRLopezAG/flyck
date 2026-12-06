import { ContextMenu, Icon, ListItem } from "nitro-router/ui";
import type { ShownTodo } from "./logic";

/** A todo's row: a circle that fills when done, tapped to complete it, as in Google Tasks. Press and hold for Delete. */
export function TodoRow({ todo, onToggle, onDelete }: { todo: ShownTodo; onToggle: () => void; onDelete: () => void }) {
  return (
    <ContextMenu items={[{ title: "Delete", icon: "ic_delete", destructive: true, onPress: onDelete }]}>
      <ListItem
        icon={todo.done ? "ic_task_checked" : "ic_task_unchecked"}
        title={todo.title}
        trailing={todo.waiting ? <Icon icon="ic_cloud_off" size={16} style={{ opacity: 0.6 }} /> : undefined}
        onPress={onToggle}
        style={{ opacity: todo.done ? 0.55 : 1 }}
      />
    </ContextMenu>
  );
}
