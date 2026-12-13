import { Form, ListItem, Section, SwipeActions } from "@flyck/ui";

export function SwipeActionsDemo() {
  return (
    <Form>
      <Section header="Swipe a row">
        <SwipeActions
          leading={[{ title: "Read", icon: "envelope.open", onPress: () => console.log("read") }]}
          trailing={[
            { title: "Archive", icon: "archivebox", color: "#6366F1", onPress: () => console.log("archive") },
            { title: "Delete", icon: "trash", destructive: true, onPress: () => console.log("delete") },
          ]}
        >
          <ListItem title="Maya Torres" subtitle="See you at eight!" />
        </SwipeActions>
      </Section>
    </Form>
  );
}
