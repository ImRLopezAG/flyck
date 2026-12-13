import { describe, expect, it } from "vite-plus/test";
import { readNavigator } from "../plugin/navigatorMap";
import {
  badgeText,
  showsDrawerNavigationIcon,
  flattenDrawer,
  selectedDrawerItem,
  type DrawerItem,
} from "./drawerOptions";

const lists = flattenDrawer({
  items: [
    { title: "All", to: "/chats" },
    { title: "Unread", to: "/chats", search: { filter: "unread" }, badge: 3 },
    { title: "Groups", to: "/chats", search: { filter: "groups" } },
  ],
  sections: [
    { title: "Lists", items: [{ id: "work", title: "Work", to: "/chats", search: { list: "work" } }] },
    {
      items: [
        { title: "Archived", to: "/chats/archived" },
        { title: "New list", onPress: () => {} },
      ],
    },
  ],
});
const resolve = (item: DrawerItem) => item.to;
const at = (pathname: string, search: Record<string, unknown> = {}) =>
  selectedDrawerItem(lists.items, { pathname, search }, resolve);

describe("drawer items", () => {
  it("puts the plain items in a first untitled section, then the sections in order", () => {
    expect(lists.sections).toEqual(["", "Lists", ""]);
    expect(lists.items.map(({ id, section }) => [id, section])).toEqual([
      ["All", 0],
      ["Unread", 0],
      ["Groups", 0],
      ["work", 1],
      ["Archived", 2],
      ["New list", 2],
    ]);
  });

  it("rejects two items with one id", () => {
    expect(() => flattenDrawer({ items: [{ title: "A" }, { title: "A" }] })).toThrow(/used twice/);
  });

  it("shows no badge for zero or an empty label", () => {
    expect([badgeText(undefined), badgeText(0), badgeText(""), badgeText(12), badgeText("new")]).toEqual([
      "",
      "",
      "",
      "12",
      "new",
    ]);
  });
});

describe("the selected drawer item", () => {
  it("is the item whose path and search params the location has", () => {
    expect(at("/chats")).toBe("All");
    expect(at("/chats", { filter: "unread" })).toBe("Unread");
    expect(at("/chats", { list: "work" })).toBe("work");
    expect(at("/chats/archived")).toBe("Archived");
  });

  it("prefers the item with the most matching search params", () => {
    // "All" matches every /chats location; "Groups" names its filter.
    expect(at("/chats", { filter: "groups", other: 1 })).toBe("Groups");
  });

  it("ignores a trailing slash and compares params as strings", () => {
    const items = flattenDrawer({ items: [{ title: "Page 2", to: "/feed", search: { page: 2 } }] }).items;
    expect(selectedDrawerItem(items, { pathname: "/feed/", search: { page: "2" } }, resolve)).toBe("Page 2");
  });

  it("does not match a missing search parameter to the literal string undefined", () => {
    const items = flattenDrawer({ items: [{ title: "Explicit", to: "/feed", search: { filter: "undefined" } }] }).items;
    expect(selectedDrawerItem(items, { pathname: "/feed", search: {} }, resolve)).toBe("");
    expect(selectedDrawerItem(items, { pathname: "/feed", search: { filter: "undefined" } }, resolve)).toBe("Explicit");
  });

  it("is none for a location no item links to", () => {
    expect(at("/settings")).toBe("");
  });

  it("skips items that resolve to no path", () => {
    expect(selectedDrawerItem(lists.items, { pathname: "/chats", search: {} }, () => undefined)).toBe("");
  });
});

describe("a drawer layout's navigator option", () => {
  it("is read by the route generator", () => {
    const code = `export const Route = createFileRoute("/_lists")({ navigator: "drawer" });`;
    expect(readNavigator("/routes/_lists.tsx", code)).toBe("drawer");
  });

  it("names every navigator in the error for another value", () => {
    const code = `export const Route = createFileRoute("/_lists")({ navigator: "sidebar" });`;
    expect(() => readNavigator("/routes/_lists.tsx", code)).toThrow(/"stack", "tabs", "split" or "drawer"/);
  });
});

describe("showsDrawerNavigationIcon", () => {
  const root = { isRoot: true, ownsLeading: false };
  it("shows on the stack's first screen by default", () => {
    expect(showsDrawerNavigationIcon({}, root)).toBe(true);
  });
  it("is left out when opted out, off the first screen, or when the screen has leading items", () => {
    expect(showsDrawerNavigationIcon({ navigationIcon: false }, root)).toBe(false);
    expect(showsDrawerNavigationIcon({}, { ...root, isRoot: false })).toBe(false);
    expect(showsDrawerNavigationIcon({}, { ...root, ownsLeading: true })).toBe(false);
  });
});
