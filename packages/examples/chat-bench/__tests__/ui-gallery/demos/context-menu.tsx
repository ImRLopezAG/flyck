import { ContextMenu, Form, ListItem, Section } from "@flyck/ui";

export function ContextMenuDemo() {
  return (
    <Form>
      <Section header="Long-press a row" footer="The menu opens on long press.">
        <ContextMenu
          items={[
            { title: "Pin", icon: "pin", onPress: () => console.log("pin") },
            { title: "Mark as unread", icon: "envelope.badge", onPress: () => console.log("unread") },
            { title: "Delete", icon: "trash", destructive: true, onPress: () => console.log("delete") },
          ]}
        >
          <ListItem title="Maya Torres" subtitle="See you at eight!" />
        </ContextMenu>
      </Section>
    </Form>
  );
}
