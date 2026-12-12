import { Menu } from "@flyck/ui";

export function MenuDemo() {
  return (
    <Menu
      title="Sort by"
      icon="arrow.up.arrow.down"
      items={[
        { title: "Date", icon: "calendar", onPress: () => console.log("date") },
        { title: "Name", icon: "textformat", onPress: () => console.log("name") },
        { title: "Clear history", icon: "trash", destructive: true, onPress: () => console.log("clear") },
      ]}
    />
  );
}
