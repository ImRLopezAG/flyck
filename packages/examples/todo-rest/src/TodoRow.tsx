import { useTheme } from "nitro-router";
import { ContextMenu, Icon, ListItem, SwipeActions, type PlatformIcon } from "nitro-router/ui";
import type { ShownTodo } from "./logic";

const TRASH: PlatformIcon = { ios: "trash", android: "ic_delete" };

/**
 * A todo's row: a circle that fills when done, tapped to complete it, as in Reminders and Tasks. A
 * done todo's title is dimmed and struck through. Swipe or press and hold for Delete.
 */
export function TodoRow({ todo, onToggle, onDelete }: { todo: ShownTodo; onToggle: () => void; onDelete: () => void }) {
  const { colors } = useTheme();
  return (
    <ContextMenu items={[{ title: "Delete", icon: TRASH, destructive: true, onPress: onDelete }]}>
      <SwipeActions
        trailing={[
          {
            title: "Delete",
            icon: TRASH,
            destructive: true,
            onPress: onDelete,
          },
        ]}
      >
        <ListItem
          icon={
            todo.done
              ? { ios: "checkmark.circle.fill", android: "ic_task_checked" }
              : { ios: "circle", android: "ic_task_unchecked" }
          }
          iconColor={todo.done ? colors.primary : colors.secondaryText}
          title={todo.title}
          dimmed={todo.done}
          strikethrough={todo.done}
          accessibilityState={todo.done ? "checked" : "unchecked"}
          trailing={
            todo.waiting ? (
              <Icon
                icon={{ ios: "icloud.slash", android: "ic_cloud_off" }}
                size={16}
                color={colors.secondaryText}
                accessibilityLabel="Waiting to sync"
              />
            ) : undefined
          }
          onPress={onToggle}
        />
      </SwipeActions>
    </ContextMenu>
  );
}
