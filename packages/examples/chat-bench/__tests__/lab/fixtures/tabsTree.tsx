import { createRootRoute, createRoute, useRouter } from "flyck";
import type { SlotDefinition } from "@flyck/testing";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { tabIcon } from "../../../src/app/_tabs/modules/helpers/tab-icon";
import { PlayerBar } from "./components/PlayerBar";
import { Screen } from "./components/Screen";
import { Text } from "./components/Text";
import { tabLab } from "./tabLab";

// The tab lab the old sync-lab app shipped as file routes, built in code for the tab harnesses:
// Inbox (a stack), Library (a split view) and Lab (hidden until the lab shows it), with the
// player slot as the tab bar's accessory, and one stack screen outside the tabs.

const label = (text: string) => () => (
  <Screen>
    <Text>{text}</Text>
  </Screen>
);
const badge = () => (tabLab.badge === "count" ? 3 : tabLab.badge === "dot" ? (true as const) : undefined);
const ROWS = Array.from({ length: 50 }, (_, index) => index + 1);

const root = createRootRoute({ notFoundComponent: label("Lab route not found") });
const home = createRoute({ getParentRoute: () => root, path: "/", component: label("Home") });
const controls = createRoute({
  getParentRoute: () => root,
  path: "controls",
  screen: { title: "Controls" },
  component: label("A stack screen outside the tabs"),
});
const tabs = createRoute({
  getParentRoute: () => root,
  id: "_tabs",
  navigator: "tabs",
  accessory: "player" as never,
  screenOptions: () => ({ tabBarLabelVisibility: tabLab.labels, tabBarMinimizeBehavior: tabLab.minimize }),
});
const inbox = createRoute({
  getParentRoute: () => tabs,
  path: "a",
  screen: () => ({ title: "Inbox", tabBarIcon: tabIcon("tray", "ic_tab_chats"), tabBarBadge: badge() }) as never,
});
const inboxIndex = createRoute({
  getParentRoute: () => inbox,
  path: "/",
  screen: { title: "Inbox" },
  component: label("Inbox tab"),
});
const message = createRoute({
  getParentRoute: () => inbox,
  path: "$id",
  screen: ({ params }: { params: { id: string } }) => ({ title: `Message ${params.id}` }),
  component: label("Message"),
});
const fullscreen = createRoute({
  getParentRoute: () => inbox,
  path: "fullscreen",
  screen: { title: "Full screen", tabBarHidden: true } as never,
  component: label("No tab bar and no player here."),
});
const library = createRoute({
  getParentRoute: () => tabs,
  path: "b",
  navigator: "split",
  screen: () => ({ title: "Library", tabBarIcon: tabIcon("books.vertical", "ic_tab_updates") }),
});
const libraryIndex = createRoute({
  getParentRoute: () => library,
  path: "/",
  screen: { title: "Library" },
  component: label("Library tab"),
});
const item = createRoute({
  getParentRoute: () => library,
  path: "$id",
  screen: { title: "Item" },
  component: label("Item"),
});
const lab = createRoute({
  getParentRoute: () => tabs,
  path: "c",
  screen: () =>
    ({
      title: "Lab",
      tabBarIcon: tabLab.search ? undefined : tabIcon("flask", "ic_tab_communities"),
      tabHidden: !tabLab.showLab,
      tabRole: tabLab.search ? "search" : undefined,
    }) as never,
});
const labIndex = createRoute({
  getParentRoute: () => lab,
  path: "/",
  screen: { title: "Lab", headerLargeTitle: true } as never,
  component: function LabTab() {
    const router = useRouter();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header="Rows">
              {ROWS.map((row) => (
                <ListItem
                  key={row}
                  title={`Row ${row}`}
                  onPress={() => void router.navigate({ to: "/c/$row", params: { row: String(row) } } as never)}
                />
              ))}
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});
const labRow = createRoute({
  getParentRoute: () => lab,
  path: "$row",
  screen: ({ params }: { params: { row: string } }) => ({ title: `Row ${params.row}` }),
  component: label("Row"),
});

export const tabsTree = root.addChildren([
  home,
  controls,
  tabs.addChildren([
    inbox.addChildren([inboxIndex, message, fullscreen]),
    library.addChildren([libraryIndex, item]),
    lab.addChildren([labIndex, labRow]),
  ]),
]);

// The player slot: its own tree, which the router puts under a copy of the tabs layout.
const slotRoot = createRootRoute();
const queue = createRoute({
  getParentRoute: () => slotRoot,
  path: "queue",
  screen: { headerShown: false },
  component: function Queue() {
    const router = useRouter();
    return (
      <PlayerBar action="Close" onAction={() => router.history.back()}>
        Player: queue
      </PlayerBar>
    );
  },
});

function PlayerDefault() {
  const router = useRouter();
  return (
    <PlayerBar action="Open queue" onAction={() => void router.navigate({ to: "/queue", slot: "player" } as never)}>
      Player: nothing playing
    </PlayerBar>
  );
}

export const tabsSlots: readonly SlotDefinition[] = [
  ["/_tabs", "player", slotRoot.addChildren([queue]), PlayerDefault],
];
