import "../../test/register";
import { describe, expect, it } from "vite-plus/test";
import { createRouter, type AnyFlyck } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import { createEntryFinder, createScreenViewReader, hostMatches } from "./screenView";

function setup() {
  const root = createRootRoute();
  const home = createRoute({ getParentRoute: () => root, path: "/", component: () => "home" });
  const a = createRoute({ getParentRoute: () => root, path: "a", component: () => "a" });
  const b = createRoute({ getParentRoute: () => root, path: "b", component: () => "b" });
  return createRouter({ routeTree: root.addChildren([home, a, b]), initialHref: "/" } as never) as AnyFlyck;
}

const keys = (router: AnyFlyck) => router.outlets.snapshot().outlets.main!.map((entry) => entry.nativeKey);

describe("a screen's view of the outlet tree", () => {
  it("keeps its identity across navigations that leave the screen alone", async () => {
    const router = setup();
    await router.load();
    const read = createScreenViewReader(router.outlets, keys(router)[0]);
    const before = read();
    expect(before.matches?.at(-1)?.routeId).toBe("/");

    await router.navigate({ to: "/a" } as never);
    await router.navigate({ to: "/b" } as never);
    expect(keys(router)).toHaveLength(3);
    expect(read()).toBe(before);
  });

  it("changes when the screen's own entry commits", async () => {
    const router = setup();
    await router.load();
    const navigation = router.navigate({ to: "/a" } as never);
    const read = createScreenViewReader(router.outlets, keys(router)[1]);
    const pending = read();
    await navigation;
    const committed = read();
    expect(committed).not.toBe(pending);
    expect(committed.status).toBe("committed");
    expect(committed.matches?.at(-1)?.routeId).toBe("/a");
  });
});

describe("a popped screen", () => {
  it("keeps its last view once the router removes its entry", async () => {
    const root = createRootRoute();
    const home = createRoute({ getParentRoute: () => root, path: "/", component: () => "home" });
    const a = createRoute({ getParentRoute: () => root, path: "a", component: () => "a" });
    const router = createRouter({ routeTree: root.addChildren([home, a]), initialHref: "/" } as never) as AnyFlyck;
    await router.load();
    await router.navigate({ to: "/a" } as never);
    const key = router.outlets.snapshot().outlets.main!.at(-1)!.nativeKey;
    const read = createScreenViewReader(router.outlets, key);
    const shown = read();
    expect(shown.matches?.at(-1)?.routeId).toBe("/a");
    router.history.back();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(router.outlets.snapshot().outlets.main!.some((entry) => entry.nativeKey === key)).toBe(false);
    expect(read()).toBe(shown);
  });
});

describe("a screen's entry for its options", () => {
  it("keeps the entry of a screen the router popped until native pops it", async () => {
    const router = setup();
    await router.load();
    await router.navigate({ to: "/a" } as never);
    const find = createEntryFinder();
    const stack = () => router.outlets.snapshot().outlets.main!;
    const popped = keys(router)[1];
    const entry = find(stack(), popped);
    expect(entry?.nativeKey).toBe(popped);

    router.history.back();
    await router.load();
    expect(keys(router)).not.toContain(popped);
    expect(find(stack(), popped)).toBe(entry);
  });
});

it("only falls back to loaded screens in the focused tabs layout", async () => {
  const router = setup();
  await router.load();
  const entry = router.outlets.snapshot().outlets.main![0]!;
  const sibling = { ...entry, matches: [{ routeId: "/account/news" }] };
  const snapshot = { focused: "saved", outlets: { main: [entry], saved: [], news: [sibling] } };
  expect(hostMatches(snapshot, ["saved", "news"])).toBe(sibling.matches);
  expect(hostMatches(snapshot, ["saved"])).toBeUndefined();
});

it("renders a nested tab's matches in its enclosing tab on a direct launch", async () => {
  const root = createRootRoute({ navigator: "tabs" } as never);
  const home = createRoute({ getParentRoute: () => root, path: "home" });
  const account = createRoute({ getParentRoute: () => root, path: "account" });
  const mail = createRoute({ getParentRoute: () => account, path: "mail", navigator: "tabs" });
  const inbox = createRoute({ getParentRoute: () => mail, path: "inbox" });
  const sent = createRoute({ getParentRoute: () => mail, path: "sent" });
  const routeTree = root.addChildren([home, account.addChildren([mail.addChildren([inbox, sent])])]);
  const router = createRouter({ routeTree, initialHref: "/account/mail/sent" } as never) as AnyFlyck;
  await router.load();
  const snapshot = router.outlets.snapshot();
  expect(snapshot.focused).toBe(sent.id);
  const key = snapshot.outlets[account.id]![0]!.nativeKey;
  const read = createScreenViewReader(router.outlets, key, [[inbox.id, sent.id]], router.nativeLayout);
  expect(read().matches?.at(-1)?.routeId).toBe(sent.id);
  router.disconnect();
});
