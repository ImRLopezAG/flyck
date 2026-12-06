import { useTheme } from "nitro-router";
import { ContextMenu, Icon, ListItem } from "nitro-router/ui";
import { SwipeActions } from "nitro-router/ui/ios";
import type { ShownTodo } from "./logic";

/** A todo's row: a circle that fills when done, tapped to complete it, as in Reminders. Swipe or press and hold for Delete. */
export function TodoRow({ todo, onToggle, onDelete }: { todo: ShownTodo; onToggle: () => void; onDelete: () => void }) {
  const { colors } = useTheme();
  return (
    <ContextMenu items={[{ title: "Delete", icon: "trash", destructive: true, onPress: onDelete }]}>
      <SwipeActions actions={[{ title: "Delete", icon: "trash", destructive: true }]} onAction={onDelete}>
        <ListItem
          icon={todo.done ? "checkmark.circle.fill" : "circle"}
          title={todo.title}
          trailing={
            todo.waiting ? (
              <Icon icon="icloud.slash" size={16} color={colors.text} style={{ opacity: 0.4 }} />
            ) : undefined
          }
          onPress={onToggle}
          style={{ opacity: todo.done ? 0.55 : 1 }}
        />
      </SwipeActions>
    </ContextMenu>
  );
}
