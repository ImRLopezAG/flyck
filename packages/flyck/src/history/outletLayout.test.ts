import { describe, expect, it } from "vite-plus/test";
import { createRootRoute, createRoute } from "../router/route";
import { createOutletTree } from "./outletHistory";
import { deriveOutletLayout, orderTabs } from "./outletLayout";

/** `/` and `/settings` on the root stack, a `_tabs` layout with a `feed` tab and a `notes` stack tab. */
function appTree() {
  const root = createRootRoute();
  const home = createRoute({ getParentRoute: () => root, path: "/" });
  const settings = createRoute({ getParentRoute: () => root, path: "settings" });
  const tabs = createRoute({ getParentRoute: () => root, id: "_tabs", navigator: "tabs" });
  const feed = createRoute({ getParentRoute: () => tabs, path: "feed" });
  const feedIndex = createRoute({ getParentRoute: () => feed, path: "/" });
  const post = createRoute({ getParentRoute: () => feed, path: "$postId" });
  const notes = createRoute({ getParentRoute: () => tabs, path: "notes", navigator: "stack" });
  const notesIndex = createRoute({ getParentRoute: () => notes, path: "/" });
  const note = createRoute({ getParentRoute: () => notes, path: "$id" });
  const compose = createRoute({ getParentRoute: () => notes, path: "compose", presentation: "modal" });
  const share = createRoute({ getParentRoute: () => notes, path: "share", presentation: "sheet" });
  return root.addChildren([
    home,
    settings,
    tabs.addChildren([feed.addChildren([feedIndex, post]), notes.addChildren([notesIndex, note, compose, share])]),
  ]);
}

const hrefs = (tree: ReturnType<typeof createOutletTree>, outlet: string) =>
  tree.snapshot().outlets[outlet]!.map((entry) => (entry.host ? "<tabs>" : entry.href));

function commitTop(tree: ReturnType<typeof createOutletTree>) {
  tree.commit(tree.history().location.state.__TSR_key!, []);
}

describe("tab order", () => {
  it("sorts tabs by tabOrder names, keeping file order for the rest", () => {
    expect(orderTabs(["/_tabs/calls", "/_tabs/chats", "/_tabs/updates", "/_tabs/you"], ["updates", "calls"])).toEqual([
      "/_tabs/updates",
      "/_tabs/calls",
      "/_tabs/chats",
      "/_tabs/you",
    ]);
    expect(orderTabs(["/_tabs/a", "/_tabs/b"], undefined)).toEqual(["/_tabs/a", "/_tabs/b"]);
  });

  it("a tabs layout's tabOrder orders its tabs and their outlets", () => {
    const root = createRootRoute();
    const tabs = createRoute({
      getParentRoute: () => root,
      id: "_tabs",
      navigator: "tabs",
      tabOrder: ["notes", "feed"],
    } as never);
    const feed = createRoute({ getParentRoute: () => tabs, path: "feed" } as never);
    const notes = createRoute({ getParentRoute: () => tabs, path: "notes" } as never);
    const tree = root.addChildren([(tabs as any).addChildren([feed, notes])]);
    const { navigators, options } = deriveOutletLayout(tree as never, "/notes");
    expect(navigators["/_tabs"]).toEqual({ kind: "tabs", tabs: ["/_tabs/notes", "/_tabs/feed"] });
    expect(options.tabs.map((tab) => tab.id)).toEqual(["/_tabs/notes", "/_tabs/feed"]);
  });
});

describe("outlet layout from the route tree", () => {
  it("a tree with a tabs layout and a notes stack produces the expected screen lists", () => {
    const { navigators, layout, options } = deriveOutletLayout(appTree(), "/");
    expect(navigators).toEqual({
      __root__: { kind: "stack", outlet: "main" },
      "/_tabs": { kind: "tabs", tabs: ["/_tabs/feed", "/_tabs/notes"] },
      "/_tabs/feed": { kind: "stack", outlet: "/_tabs/feed" },
      "/_tabs/notes": { kind: "stack", outlet: "/_tabs/notes" },
    });
    expect(layout).toEqual({ kind: "stack", outlet: "main", tabs: ["/_tabs/feed", "/_tabs/notes"] });
    expect(options.root).toEqual({ id: "main", root: "/" });
    expect(options.tabs).toEqual([
      { id: "/_tabs/feed", root: "/feed" },
      { id: "/_tabs/notes", root: "/notes" },
    ]);
    expect(options.resolve("/notes/7")).toEqual({ outlet: "/_tabs/notes", ancestors: [], modal: false });
    expect(options.resolve("/feed?tab=1")).toEqual({ outlet: "/_tabs/feed", ancestors: [], modal: false });
    expect(options.resolve("/settings")).toEqual({ outlet: "main", ancestors: ["/"], modal: false });
    expect(options.resolve("/notes/compose")).toEqual({
      outlet: "main",
      ancestors: [],
      modal: true,
      tab: "/_tabs/notes",
    });
  });

  it("a tree without navigators is one root stack", () => {
    const root = createRootRoute();
    const tree = root.addChildren([createRoute({ getParentRoute: () => root, path: "/" })]);
    const { navigators, layout, options } = deriveOutletLayout(tree, "/");
    expect(navigators).toEqual({ __root__: { kind: "stack", outlet: "main" } });
    expect(layout).toEqual({ kind: "stack", outlet: "main" });
    expect(options.tabs).toEqual([]);
  });

  it("navigating into a tab pushes the tabs screen on the root stack and the target in its tab", () => {
    const tree = createOutletTree(deriveOutletLayout(appTree(), "/").options);
    const history = tree.history();
    history.push("/notes/7");
    expect(hrefs(tree, "main")).toEqual(["/", "<tabs>"]);
    expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes", "/notes/7"]);
    expect(tree.snapshot().focused).toBe("/_tabs/notes");
    expect(history.location.href).toBe("/notes/7");
  });

  it("an app starting inside a tab starts with the tabs screen on the root stack", () => {
    const tree = createOutletTree(deriveOutletLayout(appTree(), "/notes/3").options);
    expect(hrefs(tree, "main")).toEqual(["<tabs>"]);
    expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes", "/notes/3"]);
    expect(tree.history().location.href).toBe("/notes/3");
  });

  it("a modal entry from inside a tab is placed on the root stack", () => {
    const tree = createOutletTree(deriveOutletLayout(appTree(), "/notes").options);
    const history = tree.history();
    history.push("/notes/compose");
    commitTop(tree);
    expect(hrefs(tree, "main")).toEqual(["<tabs>", "/notes/compose"]);
    expect(tree.snapshot().outlets.main!.at(-1)!.modal).toBe(true);
    expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes"]);
    expect(history.location.href).toBe("/notes/compose");
    history.push("/notes/share");
    expect(hrefs(tree, "main")).toEqual(["<tabs>", "/notes/compose", "/notes/share"]);
  });

  it("navigating to a tab route while a modal is up removes the modal entries first", () => {
    const tree = createOutletTree(deriveOutletLayout(appTree(), "/notes").options);
    const history = tree.history();
    history.push("/notes/compose");
    commitTop(tree);
    history.push("/notes/share");
    commitTop(tree);
    history.push("/feed/1");
    expect(hrefs(tree, "main")).toEqual(["<tabs>"]);
    expect(hrefs(tree, "/_tabs/feed")).toEqual(["/feed", "/feed/1"]);
    expect(tree.snapshot().focused).toBe("/_tabs/feed");
    expect(history.location.href).toBe("/feed/1");
  });

  it("a native sheet dismissal removes only the modal entries", () => {
    const tree = createOutletTree(deriveOutletLayout(appTree(), "/notes").options);
    const history = tree.history();
    history.push("/notes/9");
    commitTop(tree);
    history.push("/notes/share");
    commitTop(tree);
    tree.nativePopped("main", 1);
    expect(hrefs(tree, "main")).toEqual(["<tabs>"]);
    expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes", "/notes/9"]);
    expect(history.location.href).toBe("/notes/9");
  });

  it("navigating to a root stack route over the tabs pops back to it when it is beneath", () => {
    const tree = createOutletTree(deriveOutletLayout(appTree(), "/").options);
    const history = tree.history();
    history.push("/notes/7");
    commitTop(tree);
    history.push("/");
    expect(hrefs(tree, "main")).toEqual(["/"]);
    // The tabs screen is gone, so its tabs start over at their roots.
    expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes"]);
    expect(history.location.href).toBe("/");
  });

  it("router back at a tab root pops the tabs screen off the root stack", () => {
    const tree = createOutletTree(deriveOutletLayout(appTree(), "/").options);
    const history = tree.history();
    history.push("/feed");
    commitTop(tree);
    expect(history.canGoBack()).toBe(true);
    history.back();
    expect(hrefs(tree, "main")).toEqual(["/"]);
    expect(history.location.href).toBe("/");
  });

  it("a replace from a root stack screen into a tab takes that screen off the root stack", () => {
    const tree = createOutletTree(deriveOutletLayout(appTree(), "/settings").options);
    const history = tree.history();
    expect(hrefs(tree, "main")).toEqual(["/settings"]);
    history.replace("/notes/7");
    expect(hrefs(tree, "main")).toEqual(["<tabs>"]);
    expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes", "/notes/7"]);
    commitTop(tree);
    expect(history.location.href).toBe("/notes/7");
    // Back pops the note, and at the tab root there is nothing beneath the tabs to go back to.
    history.back();
    expect(history.location.href).toBe("/notes");
    expect(history.canGoBack()).toBe(false);
  });

  it("a replace from inside a tab to a root stack screen takes the tabs screen off", () => {
    const tree = createOutletTree(deriveOutletLayout(appTree(), "/").options);
    const history = tree.history();
    history.push("/notes/7");
    commitTop(tree);
    expect(hrefs(tree, "main")).toEqual(["/", "<tabs>"]);
    history.replace("/settings");
    expect(hrefs(tree, "main")).toEqual(["/", "/settings"]);
    expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes"]);
  });

  it("a replace from one tab into another takes the replaced screen off its tab", () => {
    const tree = createOutletTree(deriveOutletLayout(appTree(), "/").options);
    const history = tree.history();
    history.push("/notes/7");
    commitTop(tree);
    history.replace("/feed");
    expect(hrefs(tree, "main")).toEqual(["/", "<tabs>"]);
    expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes"]);
    expect(tree.snapshot().focused).toBe("/_tabs/feed");
  });
});

describe("independent tabs layouts", () => {
  it.each(["", "/es"])("resolves optional locale %s and orders each layout independently", (locale) => {
    const root = createRootRoute();
    const publicTabs = createRoute({ getParentRoute: () => root, id: "_public", navigator: "tabs" });
    const news = createRoute({ getParentRoute: () => publicTabs, path: "news" });
    const account = createRoute({
      getParentRoute: () => root,
      path: "account/{-$locale}",
      navigator: "tabs",
      tabOrder: ["saved"],
    } as never);
    const newsTab = createRoute({ getParentRoute: () => account, path: "news" });
    const saved = createRoute({ getParentRoute: () => account, path: "saved" });
    const item = createRoute({ getParentRoute: () => saved, path: "$id" });
    const tree = root.addChildren([
      publicTabs.addChildren([news]),
      account.addChildren([newsTab, saved.addChildren([item])]),
    ]);
    const path = `/account${locale}/saved/7`;
    const { options, navigators } = deriveOutletLayout(tree, path);
    expect(options.tabs).toEqual([
      { id: news.id, root: "/news" },
      { id: saved.id, root: `/account${locale}/saved` },
      { id: newsTab.id, root: `/account${locale}/news` },
    ]);
    expect(navigators[account.id]).toEqual({ kind: "tabs", tabs: [saved.id, newsTab.id] });
    expect(options.resolve(path)).toMatchObject({ outlet: saved.id, ancestors: [] });
    expect(options.resolve("/account/news").outlet).toBe(newsTab.id);
    expect(options.resolve("/news").outlet).toBe(news.id);
    const cold = createOutletTree(deriveOutletLayout(tree, "/news").options);
    cold.launch(path, {});
    expect(hrefs(cold, saved.id)).toEqual([`/account${locale}/saved`, path]);
    expect(hrefs(cold, newsTab.id)).toEqual([`/account${locale}/news`]);
  });
});

it("resolves the nearest nested tab even when the outer layout also owns a tab", () => {
  const root = createRootRoute();
  const outer = createRoute({ getParentRoute: () => root, id: "_outer", navigator: "tabs" });
  const account = createRoute({ getParentRoute: () => outer, path: "account" });
  const profile = createRoute({ getParentRoute: () => account, path: "profile" });
  const inner = createRoute({ getParentRoute: () => account, path: "mail", navigator: "tabs" });
  const inbox = createRoute({ getParentRoute: () => inner, path: "inbox" });
  const item = createRoute({ getParentRoute: () => inbox, path: "{-$folder}/item" });
  const tree = root.addChildren([
    outer.addChildren([account.addChildren([profile, inner.addChildren([inbox.addChildren([item])])])]),
  ]);
  const { options } = deriveOutletLayout(tree, "/account/profile");
  expect(options.resolve("/account/profile").outlet).toBe(account.id);
  expect(options.resolve("/account/mail/inbox/item").outlet).toBe(inbox.id);
  expect(options.resolve("/account/mail/inbox/work/item").outlet).toBe(inbox.id);
});

it("commits a lone root replacement without resetting its native controller", () => {
  const tree = createOutletTree(deriveOutletLayout(appTree(), "/").options);
  const first = tree.snapshot().outlets.main![0]!;
  tree.history().replace("/settings");
  expect(tree.snapshot().outlets.main![0]!.replacing).toBe(first);
  commitTop(tree);
  expect(tree.snapshot().outlets.main).toMatchObject([{ href: "/settings", nativeKey: first.nativeKey }]);
});

describe("blockers across the tabs screen", () => {
  const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  /** Blocks one navigation and reports where the blocker was told it goes. */
  async function toldDestination(tree: ReturnType<typeof createOutletTree>, navigate: () => void) {
    const history = tree.history();
    let told: string | undefined;
    const stop = history.block({
      blockerFn: ({ nextLocation }) => {
        told = nextLocation.href;
        return true;
      },
      enableBeforeUnload: false,
    });
    navigate();
    await flush();
    stop();
    return told;
  }

  /** Where the same navigation lands with no blocker. */
  function landing(
    setup: (tree: ReturnType<typeof createOutletTree>) => void,
    navigate: (tree: ReturnType<typeof createOutletTree>) => void,
  ) {
    const tree = createOutletTree(deriveOutletLayout(appTree(), "/").options);
    setup(tree);
    navigate(tree);
    return tree.history().location.href;
  }

  async function check(
    setup: (tree: ReturnType<typeof createOutletTree>) => void,
    navigate: (tree: ReturnType<typeof createOutletTree>) => void,
  ) {
    const tree = createOutletTree(deriveOutletLayout(appTree(), "/").options);
    setup(tree);
    return { told: await toldDestination(tree, () => navigate(tree)), landed: landing(setup, navigate) };
  }

  const open = (tree: ReturnType<typeof createOutletTree>, href: string) => {
    tree.history().push(href);
    commitTop(tree);
  };

  it("back at a tab's root tells the blocker the root stack screen it lands on", async () => {
    const result = await check(
      (tree) => open(tree, "/feed"),
      (tree) => tree.history().back(),
    );
    expect(result).toEqual({ told: "/", landed: "/" });
  });

  it("back from a modal over the tabs tells the blocker the focused tab's top screen", async () => {
    const result = await check(
      (tree) => {
        open(tree, "/notes/7");
        open(tree, "/notes/compose");
      },
      (tree) => tree.history().back(),
    );
    expect(result).toEqual({ told: "/notes/7", landed: "/notes/7" });
  });

  it("go(-2) from a modal over the only root entry tells the blocker about the tab root", async () => {
    const tree = createOutletTree(deriveOutletLayout(appTree(), "/notes/compose").options);
    expect(hrefs(tree, "main")).toEqual(["<tabs>", "/notes/compose"]);
    expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes"]);
    expect(await toldDestination(tree, () => tree.history().go(-2))).toBe("/notes");
    tree.history().go(-2);
    expect(tree.history().location.href).toBe("/notes");
  });

  it("go(-2) from a tab's second screen tells the blocker where it lands", async () => {
    const result = await check(
      (tree) => open(tree, "/notes/7"),
      (tree) => tree.history().go(-2),
    );
    expect(result).toEqual({ told: "/", landed: "/" });
  });
});

describe("letter case", () => {
  it("an href in other letter case resolves to the same outlet and presentation", () => {
    const { options } = deriveOutletLayout(appTree(), "/");
    expect(options.resolve("/NOTES/7")).toEqual(options.resolve("/notes/7"));
    expect(options.resolve("/Notes/7")).toEqual({ outlet: "/_tabs/notes", ancestors: [], modal: false });
    expect(options.resolve("/notes/COMPOSE")).toEqual({
      outlet: "main",
      ancestors: [],
      modal: true,
      tab: "/_tabs/notes",
    });
  });

  it("pushing an href in other letter case places the screen in its tab", () => {
    const tree = createOutletTree(deriveOutletLayout(appTree(), "/").options);
    tree.history().push("/FEED/2");
    expect(hrefs(tree, "main")).toEqual(["/", "<tabs>"]);
    expect(hrefs(tree, "/_tabs/feed")).toEqual(["/feed", "/FEED/2"]);
    expect(tree.snapshot().focused).toBe("/_tabs/feed");
  });

  it("with caseSensitive, an href in other letter case matches no declared route", () => {
    const { options } = deriveOutletLayout(appTree(), "/", { caseSensitive: true });
    expect(options.resolve("/NOTES/7")).toEqual({ outlet: "main", ancestors: ["/"], modal: false });
    expect(options.resolve("/notes/7").outlet).toBe("/_tabs/notes");
  });

  it.each([
    { initialHref: "/FEED", caseSensitive: false, stack: ["/FEED"] },
    { initialHref: "/FEED", caseSensitive: true, stack: ["/feed", "/FEED"] },
    { initialHref: "/FEED?filter=new", caseSensitive: false, stack: ["/feed", "/FEED?filter=new"] },
    { initialHref: "/FEED#latest", caseSensitive: false, stack: ["/feed", "/FEED#latest"] },
  ])("seeds root tabs at $initialHref with caseSensitive=$caseSensitive", ({ initialHref, caseSensitive, stack }) => {
    const root = createRootRoute({ navigator: "tabs" });
    const feed = createRoute({ getParentRoute: () => root, path: "feed" });
    const notes = createRoute({ getParentRoute: () => root, path: "notes" });
    const tree = createOutletTree(
      deriveOutletLayout(root.addChildren([feed, notes]), "/feed", { caseSensitive }).options,
    );
    tree.launch(initialHref, {});
    expect(hrefs(tree, "/feed")).toEqual(stack);
    expect(tree.history().location.href).toBe(initialHref);
    expect(tree.history().canGoBack()).toBe(stack.length > 1);
  });

  it("matches the tab's case settings after an omitted optional parent segment", () => {
    const root = createRootRoute();
    const tabs = createRoute({
      getParentRoute: () => root,
      path: "account/{-$locale}",
      navigator: "tabs",
      caseSensitive: true,
    });
    const feed = createRoute({ getParentRoute: () => tabs, path: "feed" });
    const routeTree = root.addChildren([tabs.addChildren([feed])]);
    const tree = createOutletTree(deriveOutletLayout(routeTree, "/account/FEED").options);
    expect(hrefs(tree, feed.id)).toEqual(["/account/FEED"]);
    expect(tree.history().canGoBack()).toBe(false);
  });
});
