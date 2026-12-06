import { Platform } from "nitro-ui-core";
import { Section } from "nitro-router/ui";
import { useSafeAreaInsets, View } from "nitro-ui-renderer";
import { AddButton, AddRow } from "./AddTodo";
import { EmptyState, Page, SyncFooter } from "./components";
import type { ListSource } from "./listStore";
import { newId, splitTodos, titleCase } from "./logic";
import { retryFailed, useSyncLine } from "./sync";
import { queryClient } from "./todos";
import { TodoRow } from "./TodoRow";
import { removeWithUndo } from "./undo";

const ios = Platform.OS === "ios";

/**
 * One list screen for both lists: the same rows, the same way of adding, the same line under the
 * list. Only where the list's data comes from differs, and that is `source`'s business.
 */
export function TodoList({ source, footer }: { source: ListSource; footer?: string }) {
  const { items, ready } = source.useList();
  const line = useSyncLine();
  const insets = useSafeAreaInsets();
  const { open, completed } = splitTodos(items);
  const add = (title: string) => source.add({ id: newId(), title, done: false, createdAt: Date.now() });
  // Nothing at all before the list has loaded; no spinner takes the screen.
  if (!ready) return <View layout={{ flex: 1 }} />;
  const empty = items.length === 0;
  const row = (todo: (typeof items)[number]) => (
    <TodoRow
      key={todo.id}
      // The cloud glyph says a change is held back; it stays off while the queue is being sent.
      todo={{ ...todo, waiting: todo.waiting && line.kind !== "syncing" }}
      onToggle={() => source.toggle(todo.id, !todo.done)}
      onDelete={() => removeWithUndo(source, todo)}
    />
  );
  const hasCompleted = completed.length > 0;
  return (
    <View layout={{ flex: 1 }}>
      {empty && !ios ? (
        <>
          <EmptyState
            icon={{ ios: "checklist", android: "ic_task_alt" }}
            title={`No ${source.noun.many}`}
            text={`${titleCase(source.noun.many)} you add appear here.`}
          />
          {/* Above the gesture bar and clear of the floating action button. */}
          <View layout={{ paddingBottom: insets.bottom + 16, alignItems: "center" }}>
            <SyncFooter line={line} onRetry={retryFailed} />
          </View>
        </>
      ) : (
        <Page onRefresh={() => queryClient.invalidateQueries()}>
          <Section footer={hasCompleted ? undefined : footer}>
            {open.map(row)}
            <AddRow onAdd={add} noun={source.noun.one} />
          </Section>
          {hasCompleted ? (
            <Section header={`Completed · ${completed.length}`} footer={footer}>
              {completed.map(row)}
            </Section>
          ) : null}
          <SyncFooter line={line} onRetry={retryFailed} />
          {empty ? (
            <EmptyState
              inPage
              icon={{ ios: "checklist", android: "ic_task_alt" }}
              title={`No ${titleCase(source.noun.many)}`}
            />
          ) : null}
        </Page>
      )}
      <AddButton onAdd={add} noun={source.noun.one} />
    </View>
  );
}
