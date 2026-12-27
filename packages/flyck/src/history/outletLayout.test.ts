import { parseHref } from "@tanstack/history";
import type { AnyRoute } from "@tanstack/router-core";
import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";
import { createRouter } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import { createOutletTree, REDIRECT_STATE } from "./outletHistory";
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

function matchHref(routeTree: AnyRoute, caseSensitive = false) {
  const router = createRouter({
    routeTree,
    caseSensitive,
    outlets: { root: { id: "main", root: "/" }, tabs: [], resolve: () => ({ outlet: "main", ancestors: [] }) },
  });
  onTestFinished(() => router.disconnect());
  return (href: string) => router.getMatchedRoutes(router.parseLocation(parseHref(href, undefined)).pathname);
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
  it.each([
    { name: "required prefixes", tabs: ["$id", "pre{$x}"], hrefs: ["/preX", "/other"] },
    { name: "optional prefixes", tabs: ["{-$y}", "pre{-$x}"], hrefs: ["/preX", "/other"] },
    { name: "required suffixes", tabs: ["$id", "{$x}.txt"], hrefs: ["/name.txt", "/other"] },
    { name: "an empty splat", tabs: ["a", "a/$"], hrefs: ["/a", "/a/two/parts"] },
    { name: "optional segment placement", tabs: ["{-$before}/a", "a/{-$after}"], hrefs: ["/a", "/a/x", "/x/a"] },
    { name: "splat affixes", tabs: ["pre{$}", "$"], hrefs: ["/a", "/preX", "/preX/a"] },
    { name: "encoded static text", tabs: ["a/b", "$x/$y", "b"], hrefs: ["/a/b", "/%61/B", "/%61/b", "/b"] },
    { name: "static and parameter siblings", tabs: ["$id", "news"], hrefs: ["/news", "/NEWS", "/other"] },
    { name: "an optional middle segment", tabs: ["a/{-$x}/b", "$x/$y"], hrefs: ["/a/b", "/a/x/b"] },
  ])("chooses the router's outlet for $name", ({ tabs, hrefs }) => {
    const root = createRootRoute({ navigator: "tabs" });
    const routeTree = root.addChildren(tabs.map((path) => createRoute({ getParentRoute: () => root, path })));
    const { options } = deriveOutletLayout(routeTree, hrefs[0]!);
    const match = matchHref(routeTree);

    for (const href of hrefs) {
      const [, , route] = match(href);
      expect(route, href).toBeDefined();
      expect(options.resolve(href).outlet, href).toBe(route?.id);
    }
  });

  it("uses the same basepath for matching as the app router", () => {
    const root = createRootRoute({ navigator: "tabs" });
    const literal = createRoute({ getParentRoute: () => root, path: "a/b" });
    const dynamic = createRoute({ getParentRoute: () => root, path: "$x/$y" });
    const tab = createRoute({ getParentRoute: () => root, path: "b" });
    const routeTree = root.addChildren([literal, dynamic, tab]);
    const router = createRouter({ routeTree, initialHref: "/app/b", basepath: "/app" });
    onTestFinished(() => router.disconnect());
    for (const href of ["/app/b", "/APP/b", "/app/%61/B", "/app/one/two", "/b"]) {
      const location = router.parseLocation(parseHref(href, undefined));
      const route = router.getMatchedRoutes(location.pathname)[2];
      expect(route).toBeDefined();
      router.history.push(href);
      expect(router.outlets.snapshot().focused, href).toBe(route?.id);
      router.outlets.commit(router.history.location.state.__TSR_key!, []);
    }
  });

  it("keeps the basepath in seeded tab roots and deep-link ancestors", () => {
    const root = createRootRoute({ navigator: "tabs" });
    const feed = createRoute({ getParentRoute: () => root, path: "feed" });
    const detail = createRoute({ getParentRoute: () => feed, path: "$id" });
    const edit = createRoute({ getParentRoute: () => feed, path: "$id/edit" });
    const notes = createRoute({ getParentRoute: () => root, path: "notes" });
    const routeTree = root.addChildren([feed.addChildren([detail, edit]), notes]);
    const router = createRouter({ routeTree, initialHref: "/app/feed", basepath: "/app" });
    onTestFinished(() => router.disconnect());
    expect(hrefs(router.outlets, notes.id)).toEqual(["/app/notes"]);
    router.history.push("/app/notes");
    expect(router.outlets.snapshot().focused).toBe(notes.id);
    router.outlets.commit(router.history.location.state.__TSR_key!, []);
    router.history.push("/app/feed/42/edit");
    expect(hrefs(router.outlets, feed.id)).toEqual(["/app/feed", "/app/feed/42", "/app/feed/42/edit"]);
  });

  it("matches rewritten incoming URLs using the app's basepath", () => {
    const root = createRootRoute({ navigator: "tabs" });
    const dynamic = createRoute({ getParentRoute: () => root, path: "$x/$y" });
    const inbox = createRoute({ getParentRoute: () => root, path: "inbox" });
    const router = createRouter({
      routeTree: root.addChildren([dynamic, inbox]),
      basepath: "/app",
      rewrite: {
        input: ({ url }) => {
          url.pathname = url.pathname === "/alias" ? "/app/inbox" : "/app/unknown/path";
          return url;
        },
      },
    });
    onTestFinished(() => router.disconnect());
    const href = router.resolveIncomingUrl("/alias")!;
    const parsed = router.parseLocation(parseHref(href, undefined));
    expect(router.getMatchedRoutes(parsed.pathname)[2]?.id).toBe(inbox.id);
    router.history.push(href);
    expect(router.outlets.snapshot().focused).toBe(inbox.id);
  });

  it("keeps the incoming encoding in ancestors of a deep link", () => {
    const root = createRootRoute();
    const detail = createRoute({ getParentRoute: () => root, path: "files/$name" });
    const edit = createRoute({ getParentRoute: () => root, path: "files/$name/edit" });
    const routeTree = root.addChildren([detail, edit]);
    const { options } = deriveOutletLayout(routeTree, "/");
    expect(options.resolve("/files/%61%20b%2Fc/edit").ancestors).toEqual(["/files/%61%20b%2Fc"]);
  });

  it("does not populate the global server cache when discovering outlets", () => {
    vi.stubGlobal("__TSR_CACHE__", undefined);
    try {
      deriveOutletLayout(appTree(), "/");
      expect(globalThis.__TSR_CACHE__ === undefined).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("sends a path with segments left over past a modal or a tab screen to the root stack, not that modal or tab", () => {
    const { options } = deriveOutletLayout(appTree(), "/");
    for (const href of ["/notes/compose/bad", "/notes/one/bad", "/feed/one/bad"]) {
      expect(options.resolve!(href), href).toMatchObject({ outlet: "main", modal: false, tab: undefined });
    }
    expect(options.resolve!("/notes/compose")).toMatchObject({ modal: true, tab: "/_tabs/notes" });
    expect(options.resolve!("/notes/one")).toMatchObject({ outlet: "/_tabs/notes", modal: false });
  });

  it("does not throw on malformed percent escapes during outlet discovery", () => {
    const { options } = deriveOutletLayout(appTree(), "/notes/%E0%A4");
    expect(options.resolve("/notes/%zz").outlet).toBe("main");
  });

  it("matches the router across pathless layouts, index routes and per-route case settings", () => {
    const root = createRootRoute();
    const tabs = createRoute({ getParentRoute: () => root, id: "_tabs", navigator: "tabs" });
    const folder = createRoute({ getParentRoute: () => tabs, path: "Folder/{-$lang}", caseSensitive: true });
    const layout = createRoute({ getParentRoute: () => folder, id: "_layout" });
    const index = createRoute({ getParentRoute: () => layout, path: "/", presentation: "modal" });
    const detail = createRoute({ getParentRoute: () => layout, path: "Item", caseSensitive: false });
    const fallback = createRoute({ getParentRoute: () => tabs, path: "$" });
    const routeTree = root.addChildren([
      tabs.addChildren([folder.addChildren([layout.addChildren([index, detail])]), fallback]),
    ]);
    const { options } = deriveOutletLayout(routeTree, "/Folder");
    const match = matchHref(routeTree);

    for (const href of ["/Folder", "/Folder/es", "/Folder/ITEM", "/Folder/es/ITEM", "/folder/es/ITEM"]) {
      const [branch, , route] = match(href);
      const modal = route?.options.presentation === "modal";
      expect(options.resolve(href), href).toMatchObject({
        outlet: modal ? "main" : branch[2]?.id,
        tab: modal ? branch[2]?.id : undefined,
        modal,
      });
    }
  });

  it("prefers a static match in an earlier segment over a static match after an optional locale", () => {
    const root = createRootRoute();
    const tabs = createRoute({ getParentRoute: () => root, path: "{-$locale}", navigator: "tabs" });
    const feed = createRoute({ getParentRoute: () => tabs, path: "feed/{-$x}" });
    const notes = createRoute({ getParentRoute: () => tabs, path: "notes" });
    const routeTree = root.addChildren([tabs.addChildren([feed, notes])]);
    const match = matchHref(routeTree);
    const { options } = deriveOutletLayout(routeTree, "/feed/notes");

    for (const [href, tab] of [
      ["/feed/notes", feed],
      ["/es/feed/notes", feed],
      ["/feed", feed],
      ["/es/notes", notes],
      ["/notes", notes],
    ] as const) {
      expect(match(href)[2]?.id).toBe(tab.id);
      expect(options.resolve(href).outlet).toBe(tab.id);
    }
  });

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

describe("a pop held by a blocker while the tree changes under it", () => {
  const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  /** `/` beneath the tabs, `/feed/1` in the feed tab and `/notes/7` in the focused notes tab. */
  function openTabs() {
    const tree = createOutletTree(deriveOutletLayout(appTree(), "/").options);
    for (const href of ["/feed/1", "/notes/7"]) {
      tree.history().push(href);
      commitTop(tree);
    }
    return tree;
  }

  /** Registers a blocker whose answers the test gives one at a time. */
  function hold(tree: ReturnType<typeof createOutletTree>) {
    const asked: string[] = [];
    const answers: ((blocked: boolean) => void)[] = [];
    const stop = tree.history().block({
      blockerFn: ({ currentLocation, nextLocation }) => {
        asked.push(`${currentLocation.href} > ${nextLocation.href}`);
        return new Promise<boolean>((resolve) => answers.push(resolve));
      },
      enableBeforeUnload: false,
    });
    const answer = async (blocked: boolean) => {
      answers.shift()!(blocked);
      await flush();
    };
    return { asked, answer, stop };
  }

  it("a tab selected before the blocker is asked is the one it is asked about", async () => {
    const tree = openTabs();
    const { asked, answer } = hold(tree);
    tree.history().back();
    tree.tabSelected("/_tabs/feed");
    await flush();
    expect(asked).toEqual(["/feed/1 > /feed"]);
    await answer(false);
    expect(hrefs(tree, "/_tabs/feed")).toEqual(["/feed"]);
    expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes", "/notes/7"]);
  });

  it.each([
    { name: "back", pop: (tree: ReturnType<typeof createOutletTree>) => tree.history().back() },
    { name: "go(-1)", pop: (tree: ReturnType<typeof createOutletTree>) => tree.history().go(-1) },
  ])("a tab selected while the blocker decides on $name makes it decide again", async ({ pop }) => {
    for (const blocked of [true, false]) {
      const tree = openTabs();
      const { asked, answer } = hold(tree);
      pop(tree);
      await flush();
      tree.tabSelected("/_tabs/feed");
      await answer(false);
      expect(asked).toEqual(["/notes/7 > /notes", "/feed/1 > /feed"]);
      expect(hrefs(tree, "/_tabs/feed")).toEqual(["/feed", "/feed/1"]);
      await answer(blocked);
      expect(hrefs(tree, "/_tabs/feed")).toEqual(blocked ? ["/feed", "/feed/1"] : ["/feed"]);
      expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes", "/notes/7"]);
      expect(asked).toHaveLength(2);
    }
  });

  it("a tab selected after the pop landed changes nothing about it", async () => {
    const tree = openTabs();
    const { asked, answer } = hold(tree);
    tree.history().back();
    await flush();
    await answer(false);
    tree.tabSelected("/_tabs/feed");
    await flush();
    expect(asked).toEqual(["/notes/7 > /notes"]);
    expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes"]);
    expect(hrefs(tree, "/_tabs/feed")).toEqual(["/feed", "/feed/1"]);
  });

  it("leaving the tab and coming back before the answer asks once", async () => {
    const tree = openTabs();
    const { asked, answer } = hold(tree);
    tree.history().back();
    await flush();
    tree.tabSelected("/_tabs/feed");
    tree.tabSelected("/_tabs/notes");
    await answer(false);
    expect(asked).toEqual(["/notes/7 > /notes"]);
    expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes"]);
  });

  it("a tab selected between two blockers' answers makes both decide again", async () => {
    const tree = openTabs();
    const first = hold(tree);
    const second = hold(tree);
    tree.history().back();
    await flush();
    await first.answer(false);
    tree.tabSelected("/_tabs/feed");
    await second.answer(false);
    await first.answer(false);
    expect(hrefs(tree, "/_tabs/feed")).toEqual(["/feed", "/feed/1"]);
    await second.answer(false);
    expect(first.asked).toEqual(["/notes/7 > /notes", "/feed/1 > /feed"]);
    expect(second.asked).toEqual(["/notes/7 > /notes", "/feed/1 > /feed"]);
    expect(hrefs(tree, "/_tabs/feed")).toEqual(["/feed"]);
  });

  it("the newly selected tab's own blocker is asked, and one that left is not", async () => {
    const tree = openTabs();
    const notes = hold(tree);
    tree.history().back();
    await flush();
    tree.tabSelected("/_tabs/feed");
    notes.stop();
    const feed = hold(tree);
    await notes.answer(false);
    expect(notes.asked).toEqual(["/notes/7 > /notes"]);
    expect(feed.asked).toEqual(["/feed/1 > /feed"]);
    await feed.answer(true);
    expect(hrefs(tree, "/_tabs/feed")).toEqual(["/feed", "/feed/1"]);
  });

  it("a back waiting behind another navigation asks the blockers of the tab selected meanwhile", async () => {
    const tree = openTabs();
    const notes = hold(tree);
    tree.history().push("/notes/9");
    tree.history().back();
    await flush();
    tree.tabSelected("/_tabs/feed");
    notes.stop();
    const feed = hold(tree);
    await notes.answer(true);
    expect(notes.asked).toEqual(["/notes/7 > /notes/9"]);
    expect(feed.asked).toEqual(["/feed/1 > /feed"]);
    await feed.answer(true);
    expect(hrefs(tree, "/_tabs/feed")).toEqual(["/feed", "/feed/1"]);
  });

  it("two tab roots with the same screen beneath them are still different screens to leave", async () => {
    const tree = createOutletTree(deriveOutletLayout(appTree(), "/").options);
    tree.history().push("/notes");
    commitTop(tree);
    const { asked, answer } = hold(tree);
    tree.history().back();
    await flush();
    tree.tabSelected("/_tabs/feed");
    await answer(false);
    expect(asked).toEqual(["/notes > /", "/feed > /"]);
    await answer(true);
    expect(hrefs(tree, "main")).toEqual(["/", "<tabs>"]);
  });

  it("a pop that has nowhere to go from the newly selected tab is dropped without asking", async () => {
    const tree = createOutletTree(deriveOutletLayout(appTree(), "/notes/7").options);
    const { asked, answer } = hold(tree);
    tree.history().back();
    await flush();
    tree.tabSelected("/_tabs/feed");
    await answer(false);
    expect(asked).toEqual(["/notes/7 > /notes"]);
    expect(hrefs(tree, "/_tabs/feed")).toEqual(["/feed"]);
    expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes", "/notes/7"]);
  });

  it("a screen removed natively while the blocker decides makes it decide on the next one", async () => {
    const tree = openTabs();
    tree.history().push("/notes/8");
    commitTop(tree);
    const { asked, answer } = hold(tree);
    tree.history().back();
    await flush();
    tree.nativePopped("/_tabs/notes", 1);
    await answer(false);
    expect(asked).toEqual(["/notes/8 > /notes/7", "/notes/7 > /notes"]);
    await answer(true);
    expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes", "/notes/7"]);
  });

  it.each([
    { name: "at once", wait: () => undefined },
    { name: "after a wait", wait: () => Promise.resolve() },
  ])("a blocker that switches tabs each time it approves $name ends the pop, and later ones run", async ({ wait }) => {
    const tree = openTabs();
    const asked: string[] = [];
    const stop = tree.history().block({
      blockerFn: async ({ currentLocation }) => {
        asked.push(currentLocation.href);
        // Stops a pop that never ends, so the test fails instead of hanging.
        if (asked.length > 20) throw new Error("asked without end");
        await wait();
        tree.tabSelected(tree.snapshot().focused === "/_tabs/feed" ? "/_tabs/notes" : "/_tabs/feed");
        return false;
      },
      enableBeforeUnload: false,
    });
    tree.history().back();
    tree.history().push("/notes/9", undefined, { ignoreBlocker: true });
    await flush();
    expect(asked).toEqual(["/notes/7", "/feed/1", "/notes/7", "/feed/1"]);
    expect(hrefs(tree, "/_tabs/feed")).toEqual(["/feed", "/feed/1"]);
    expect(tree.history().location.href).toBe("/notes/9");
    commitTop(tree);
    stop();
    tree.history().back();
    expect(tree.history().location.href).not.toBe("/notes/9");
  });

  it("switching tabs and back while blockers wait asks about the first screens again and then pops", async () => {
    const tree = openTabs();
    const { asked, answer } = hold(tree);
    tree.history().back();
    await flush();
    tree.tabSelected("/_tabs/feed");
    await answer(false);
    tree.tabSelected("/_tabs/notes");
    await answer(false);
    await answer(false);
    expect(asked).toEqual(["/notes/7 > /notes", "/feed/1 > /feed", "/notes/7 > /notes"]);
    expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes"]);
    expect(hrefs(tree, "/_tabs/feed")).toEqual(["/feed", "/feed/1"]);
  });

  it("returning to a tab whose blockers were never asked asks them", async () => {
    const tree = openTabs();
    const { asked, answer } = hold(tree);
    tree.history().push("/notes/9");
    tree.history().back();
    await flush();
    tree.tabSelected("/_tabs/feed");
    await answer(true);
    tree.tabSelected("/_tabs/notes");
    await answer(false);
    expect(asked).toEqual(["/notes/7 > /notes/9", "/feed/1 > /feed", "/notes/7 > /notes"]);
    await answer(false);
    expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes"]);
    expect(hrefs(tree, "/_tabs/feed")).toEqual(["/feed", "/feed/1"]);
  });

  it("a push asks again before landing in the tab selected while its blocker waits", async () => {
    const tree = openTabs();
    const { asked, answer } = hold(tree);
    tree.history().push("/feed/2");
    await flush();
    tree.tabSelected("/_tabs/feed");
    await answer(false);
    expect(asked).toEqual(["/notes/7 > /feed/2", "/feed/1 > /feed/2"]);
    expect(hrefs(tree, "/_tabs/feed")).toEqual(["/feed", "/feed/1"]);
    await answer(false);
    expect(hrefs(tree, "/_tabs/feed")).toEqual(["/feed", "/feed/1", "/feed/2"]);
    expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes", "/notes/7"]);
  });

  it("a replace asks again before replacing the top of the newly selected tab", async () => {
    const tree = openTabs();
    const { asked, answer } = hold(tree);
    tree.history().replace("/feed/2");
    await flush();
    tree.tabSelected("/_tabs/feed");
    await answer(false);
    expect(asked).toEqual(["/notes/7 > /feed/2", "/feed/1 > /feed/2"]);
    expect(hrefs(tree, "/_tabs/feed")).toEqual(["/feed", "/feed/1"]);
    await answer(false);
    expect(hrefs(tree, "/_tabs/feed")).toEqual(["/feed", "/feed/2"]);
    expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes", "/notes/7"]);
  });

  it("a push asks again when a native pop removes the screen it would leave", async () => {
    const tree = openTabs();
    const { asked, answer } = hold(tree);
    tree.history().push("/notes/9");
    await flush();
    tree.nativePopped("/_tabs/notes", 1);
    await answer(false);
    expect(asked).toEqual(["/notes/7 > /notes/9", "/notes > /notes/9"]);
    await answer(false);
    expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes", "/notes/9"]);
  });

  it.each(["push", "replace"] as const)("%s asks again after returning to the original tab", async (method) => {
    const tree = openTabs();
    const { asked, answer } = hold(tree);
    tree.history()[method]("/notes/9");
    await flush();
    tree.tabSelected("/_tabs/feed");
    await answer(false);
    expect(asked).toEqual(["/notes/7 > /notes/9", "/feed/1 > /notes/9"]);
    tree.tabSelected("/_tabs/notes");
    await answer(false);
    expect(asked).toEqual(["/notes/7 > /notes/9", "/feed/1 > /notes/9", "/notes/7 > /notes/9"]);
    await answer(false);
    expect(hrefs(tree, "/_tabs/notes")).toEqual(
      method === "push" ? ["/notes", "/notes/7", "/notes/9"] : ["/notes", "/notes/9"],
    );
  });

  it.each([false, true])(
    "a push blocker that switches tabs and returns %s lets later navigation run",
    async (blocked) => {
      const tree = openTabs();
      const asked: string[] = [];
      const stop = tree.history().block({
        blockerFn: ({ currentLocation, nextLocation }) => {
          asked.push(`${currentLocation.href} > ${nextLocation.href}`);
          if (asked.length > 20) throw new Error("asked without end");
          tree.tabSelected(tree.snapshot().focused === "/_tabs/feed" ? "/_tabs/notes" : "/_tabs/feed");
          return blocked;
        },
        enableBeforeUnload: false,
      });
      tree.history().push("/notes/9");
      await flush();
      expect(asked).toEqual(
        blocked
          ? ["/notes/7 > /notes/9"]
          : ["/notes/7 > /notes/9", "/feed/1 > /notes/9", "/notes/7 > /notes/9", "/feed/1 > /notes/9"],
      );
      expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes", "/notes/7"]);
      expect(hrefs(tree, "/_tabs/feed")).toEqual(["/feed", "/feed/1"]);
      stop();
      tree.history().push("/notes/10");
      expect(tree.history().location.href).toBe("/notes/10");
    },
  );

  it.each(["push", "replace"] as const)("%s with no tab change asks once in a browser", async (method) => {
    const tree = openTabs();
    vi.stubGlobal("document", {});
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const { asked, answer } = hold(tree);
    tree.history()[method]("/notes/9");
    await flush();
    await answer(false);
    expect(asked).toEqual(["/notes/7 > /notes/9"]);
    expect(tree.history().location.href).toBe("/notes/9");
  });

  it("a queued push asks a blocker registered before it is judged", async () => {
    const tree = openTabs();
    const first = hold(tree);
    tree.history().push("/notes/8");
    await flush();
    first.stop();
    tree.history().push("/notes/9");
    const second = hold(tree);
    await first.answer(true);
    expect(second.asked).toEqual(["/notes/7 > /notes/9"]);
    await second.answer(true);
    expect(tree.history().location.href).toBe("/notes/7");
  });

  it.each(["push", "replace", "back"] as const)("a pending %s asks newly registered blockers", async (method) => {
    const tree = openTabs();
    const first = hold(tree);
    const removed = hold(tree);
    if (method === "back") tree.history().back();
    else tree.history()[method]("/notes/9");
    await flush();
    removed.stop();
    const added = hold(tree);
    await first.answer(false);
    const destination = method === "back" ? "/notes" : "/notes/9";
    expect(removed.asked).toEqual([]);
    expect(added.asked).toEqual([`/notes/7 > ${destination}`]);
    await added.answer(false);
    expect(first.asked).toEqual([`/notes/7 > ${destination}`]);
    expect(tree.history().location.href).toBe(destination);
  });

  it.each(["push", "replace", "back"] as const)(
    "a blocker repeatedly calling %s stops at depth eight, including after an await",
    async (method) => {
      for (const defer of [false, true]) {
        const tree = openTabs();
        const navigate = () => {
          if (method === "back") tree.history().back();
          else tree.history()[method]("/notes/9");
        };
        vi.stubGlobal("__DEV__", true);
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        onTestFinished(() => {
          warn.mockRestore();
          vi.unstubAllGlobals();
        });
        let calls = 0;
        const redirect = () => {
          if (++calls < 20) navigate();
          return true;
        };
        const stop = tree.history().block({
          blockerFn: ({ nextLocation }) => {
            if (nextLocation.href === "/notes/10") return false;
            return defer ? Promise.resolve().then(redirect) : redirect();
          },
          enableBeforeUnload: false,
        });
        navigate();
        await flush();
        expect(calls).toBe(9);
        expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("a blocker keeps navigating"));
        expect(tree.history().location.href).toBe("/notes/7");
        tree.history().push("/notes/10");
        await flush();
        expect(tree.history().location.href).toBe("/notes/10");
        stop();
        warn.mockRestore();
      }
    },
  );

  it("a blocker can redirect once and veto the original push", async () => {
    const tree = openTabs();
    const asked: string[] = [];
    tree.history().block({
      blockerFn: async ({ nextLocation }) => {
        asked.push(nextLocation.href);
        if (nextLocation.href !== "/notes/8") return false;
        await Promise.resolve();
        tree.history().replace("/notes/9");
        return true;
      },
      enableBeforeUnload: false,
    });
    tree.history().push("/notes/8");
    await flush();
    expect(asked).toEqual(["/notes/8", "/notes/9"]);
    expect(hrefs(tree, "/_tabs/notes")).toEqual(["/notes", "/notes/9"]);
  });

  it("drops a pending push when blockers keep registering replacements", async () => {
    const tree = openTabs();
    vi.stubGlobal("__DEV__", true);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => {
      warn.mockRestore();
      vi.unstubAllGlobals();
    });
    let asked = 0;
    const register = () => {
      const stop = tree.history().block({
        blockerFn: () => {
          if (++asked < 20) {
            stop();
            unregister = register();
          }
          return false;
        },
        enableBeforeUnload: false,
      });
      return stop;
    };
    let unregister = register();
    tree.history().push("/notes/9");
    await flush();
    expect(asked).toBe(9);
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("blockers keep being registered"));
    expect(tree.history().location.href).toBe("/notes/7");
    unregister();
    tree.history().push("/notes/10");
    expect(tree.history().location.href).toBe("/notes/10");
  });

  it("asks all forty blockers registered before a navigation", async () => {
    const tree = openTabs();
    const asked: number[] = [];
    for (let index = 0; index < 40; index++) {
      tree.history().block({
        blockerFn: () => {
          asked.push(index);
          return false;
        },
        enableBeforeUnload: false,
      });
    }
    tree.history().push("/notes/9");
    await flush();
    expect(asked).toEqual(Array.from({ length: 40 }, (_, index) => index));
    expect(tree.history().location.href).toBe("/notes/9");
  });

  it.each([false, true])("a later navigation runs after a blocker fails at depth eight, async=%s", async (defer) => {
    const tree = openTabs();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    onTestFinished(() => error.mockRestore());
    let calls = 0;
    const redirectOrFail = () => {
      if (++calls < 9) {
        tree.history().push("/notes/8");
        return true;
      }
      throw new Error("blocker failed");
    };
    tree.history().block({
      blockerFn: ({ nextLocation }) => {
        if (nextLocation.href !== "/notes/8") return false;
        return defer ? Promise.resolve().then(redirectOrFail) : redirectOrFail();
      },
      enableBeforeUnload: false,
    });
    tree.history().push("/notes/8");
    await flush();
    expect(calls).toBe(9);
    expect(error).toHaveBeenCalledOnce();
    expect(tree.history().location.href).toBe("/notes/7");
    tree.history().push("/notes/10");
    await flush();
    expect(tree.history().location.href).toBe("/notes/10");
  });

  it("queues a user's second navigation while the first awaits confirmation", async () => {
    const tree = openTabs();
    const { asked, answer } = hold(tree);
    tree.history().push("/notes/8");
    await flush();
    tree.history().replace("/notes/9");
    expect(asked).toEqual(["/notes/7 > /notes/8"]);
    await answer(false);
    expect(asked).toEqual(["/notes/7 > /notes/8", "/notes/8 > /notes/9"]);
    await answer(false);
    expect(tree.history().location.href).toBe("/notes/9");
  });
});

describe("letter case", () => {
  it("keeps separate entries for encoded paths whose matched parameters differ by case", () => {
    const root = createRootRoute();
    const literal = createRoute({ getParentRoute: () => root, path: "a/b" });
    const dynamic = createRoute({ getParentRoute: () => root, path: "$x/$y" });
    const routeTree = root.addChildren([literal, dynamic]);
    const tree = createOutletTree(deriveOutletLayout(routeTree, "/").options);
    const match = matchHref(routeTree);
    const upper = "/%63/%42";
    const lower = "/%63/%62";
    expect(match(upper)[2]?.id).toBe(dynamic.id);
    expect(match(lower)[2]?.id).toBe(dynamic.id);
    expect(match(upper)[1]).toMatchObject({ y: "B" });
    expect(match(lower)[1]).toMatchObject({ y: "b" });

    tree.history().push(upper);
    commitTop(tree);
    tree.history().push(lower);
    expect(hrefs(tree, "main")).toEqual(["/", upper, lower]);
  });

  it("reuses the stack entry for encoded static text in other letter case", () => {
    const root = createRootRoute();
    const literal = createRoute({ getParentRoute: () => root, path: "a/b" });
    const dynamic = createRoute({ getParentRoute: () => root, path: "$x/$y" });
    const routeTree = root.addChildren([literal, dynamic]);
    const tree = createOutletTree(deriveOutletLayout(routeTree, "/").options);
    const match = matchHref(routeTree);
    const upper = "/%61/B";
    const lower = "/a/b";
    expect(match(upper)[2]?.id).toBe(literal.id);
    expect(match(lower)[2]?.id).toBe(literal.id);

    tree.history().push(upper);
    commitTop(tree);
    const { nativeKey } = tree.snapshot().outlets.main!.at(-1)!;
    tree.history().push(lower);
    expect(hrefs(tree, "main")).toEqual(["/", lower]);
    expect(tree.snapshot().outlets.main!.at(-1)!.nativeKey).toBe(nativeKey);
  });

  it("reuses a dynamic tab root when the router decodes the same parameter value", () => {
    const root = createRootRoute({ navigator: "tabs" });
    const team = createRoute({ getParentRoute: () => root, path: "team/$name" });
    const routeTree = root.addChildren([team]);
    const encoded = "/team/%41";
    const decoded = "/team/A";
    const tree = createOutletTree(deriveOutletLayout(routeTree, encoded).options);
    const match = matchHref(routeTree);
    expect(match(encoded)[1]).toEqual(match(decoded)[1]);
    expect(hrefs(tree, team.id)).toEqual([encoded]);
  });

  it.each([false, true])("compares root stack entries with router caseSensitive=%s", (caseSensitive) => {
    const routeTree = appTree();
    const match = matchHref(routeTree, caseSensitive);
    const tree = createOutletTree(deriveOutletLayout(routeTree, "/", { caseSensitive }).options);
    const history = tree.history();
    history.push("/settings");
    commitTop(tree);
    const { nativeKey } = tree.snapshot().outlets.main!.at(-1)!;
    history.push("/SETTINGS");
    expect(match("/SETTINGS")[2]?.id).toBe(caseSensitive ? undefined : "/settings");
    expect(hrefs(tree, "main")).toEqual(caseSensitive ? ["/", "/settings", "/SETTINGS"] : ["/", "/SETTINGS"]);
    if (!caseSensitive) expect(tree.snapshot().outlets.main!.at(-1)!.nativeKey).toBe(nativeKey);
  });

  it("compares static text in tab details but preserves parameter case, search, and hash", () => {
    const tree = createOutletTree(deriveOutletLayout(appTree(), "/").options);
    const history = tree.history();
    for (const href of [
      "/feed/Item?sort=new#top",
      "/feed/item?sort=new#top",
      "/FEED/Item?sort=old#top",
      "/feed/Item?sort=new#bottom",
    ]) {
      history.push(href);
      commitTop(tree);
    }
    expect(hrefs(tree, "/_tabs/feed")).toEqual([
      "/feed",
      "/feed/Item?sort=new#top",
      "/feed/item?sort=new#top",
      "/FEED/Item?sort=old#top",
      "/feed/Item?sort=new#bottom",
    ]);
    history.push("/FEED/Item?sort=new#top");
    expect(hrefs(tree, "/_tabs/feed")).toEqual(["/feed", "/FEED/Item?sort=new#top"]);
  });

  it("uses each route's case setting for a detail's static text and parameter affixes", () => {
    const root = createRootRoute({ navigator: "tabs" });
    const feed = createRoute({ getParentRoute: () => root, path: "feed" });
    const post = createRoute({ getParentRoute: () => feed, path: "Item-{$id}", caseSensitive: false });
    const notes = createRoute({ getParentRoute: () => root, path: "notes" });
    const routeTree = root.addChildren([feed.addChildren([post]), notes]);
    const match = matchHref(routeTree, true);
    const tree = createOutletTree(deriveOutletLayout(routeTree, "/feed", { caseSensitive: true }).options);
    const history = tree.history();
    for (const href of ["/feed/Item-Alpha", "/feed/item-alpha"]) {
      expect(match(href)[2]?.id).toBe(post.id);
      history.push(href);
      commitTop(tree);
    }
    history.push("/feed/ITEM-Alpha");
    expect(hrefs(tree, feed.id)).toEqual(["/feed", "/feed/ITEM-Alpha"]);
    expect(match("/FEED/ITEM-Alpha")[2]?.id).toBeUndefined();
    history.push("/FEED/ITEM-Alpha");
    expect(hrefs(tree, feed.id)).toEqual(["/feed", "/feed/ITEM-Alpha", "/FEED/ITEM-Alpha"]);
  });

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

  /** `feed` and `notes` tabs as the root navigator, beneath `prefix` when given. */
  function rootTabs(initialHref: string, { caseSensitive = false, prefix = "", resetOnRedirect = false } = {}) {
    const root = createRootRoute({ navigator: "tabs" });
    const feed = createRoute({ getParentRoute: () => root, path: `${prefix}feed` });
    const post = createRoute({ getParentRoute: () => feed, path: "$id" });
    const notes = createRoute({ getParentRoute: () => root, path: `${prefix}notes` });
    const routeTree = root.addChildren([feed.addChildren([post]), notes]);
    const { options } = deriveOutletLayout(routeTree, initialHref, { caseSensitive });
    return { tree: createOutletTree({ ...options, resetOnRedirect }), feed: feed.id, notes: notes.id };
  }

  it("returning to a tab root in other letter case keeps one entry and its native screen", () => {
    const { tree, feed } = rootTabs("/FeEd");
    const { nativeKey } = tree.snapshot().outlets[feed]![0]!;
    tree.history().push("/notes");
    tree.history().push("/feed");
    expect(tree.snapshot().outlets[feed]).toMatchObject([{ href: "/feed", nativeKey }]);
    expect(tree.history().location.href).toBe("/feed");
    expect(tree.history().canGoBack()).toBe(false);
  });

  it("going to a tab root in other letter case from its detail pops back to the root", () => {
    const { tree, feed } = rootTabs("/feed");
    tree.history().push("/feed/2");
    commitTop(tree);
    tree.history().push("/FEED");
    expect(hrefs(tree, feed)).toEqual(["/FEED"]);
  });

  it.each(["/FEED?filter=new", "/FEED#latest", "/feed?filter=new"])("%s stays apart from the tab root", (href) => {
    const { tree, feed } = rootTabs("/feed");
    tree.history().push("/notes");
    tree.history().push(href);
    expect(hrefs(tree, feed)).toEqual(["/feed", href]);
  });

  it("a root showing a search is not the root in other letter case", () => {
    const { tree, feed } = rootTabs("/feed");
    tree.history().replace("/feed?filter=new");
    commitTop(tree);
    tree.history().push("/FEED");
    expect(hrefs(tree, feed)).toEqual(["/feed?filter=new", "/FEED"]);
  });

  it("with caseSensitive, a tab root in other letter case is another entry", () => {
    const { tree, feed } = rootTabs("/feed", { caseSensitive: true });
    tree.history().push("/notes");
    tree.history().push("/FeEd");
    expect(hrefs(tree, feed)).toEqual(["/feed", "/FeEd"]);
    expect(tree.history().canGoBack()).toBe(true);
  });

  it.each([
    { caseSensitive: false, stack: ["/feed"] },
    { caseSensitive: true, stack: ["/FeEd", "/feed"] },
  ])("a redirect to a tab root compares it with caseSensitive=$caseSensitive", ({ caseSensitive, stack }) => {
    const { tree, feed } = rootTabs("/feed", { caseSensitive, resetOnRedirect: true });
    tree.history().replace("/FeEd");
    commitTop(tree);
    tree.history().replace("/feed", { [REDIRECT_STATE]: true } as never);
    expect(hrefs(tree, feed)).toEqual(stack);
  });

  it("a launch keeps the native screen of a root in other letter case", () => {
    const { tree, feed } = rootTabs("/FEED");
    const { nativeKey } = tree.snapshot().outlets[feed]![0]!;
    tree.launch("/feed/2", {});
    expect(tree.snapshot().outlets[feed]).toMatchObject([{ nativeKey }, { href: "/feed/2" }]);
  });

  it("a tab whose root has a parameter keeps its stack when only fixed text changes case", () => {
    const { tree, feed } = rootTabs("/S/demo/FEED", { prefix: "s/$space/" });
    const { nativeKey } = tree.snapshot().outlets[feed]![0]!;
    tree.history().push("/s/demo/feed/2");
    commitTop(tree);
    expect(tree.snapshot().outlets[feed]).toMatchObject([{ nativeKey }, { href: "/s/demo/feed/2" }]);
    // Switching tabs keeps the feed's screens.
    tree.history().push("/s/demo/notes");
    expect(tree.snapshot().outlets[feed]).toMatchObject([{ nativeKey }, { href: "/s/demo/feed/2" }]);
    // A parameter's value keeps its case, so another value starts the tab over.
    tree.history().push("/s/DEMO/feed");
    expect(hrefs(tree, feed)).toEqual(["/s/DEMO/feed"]);
    expect(tree.snapshot().outlets[feed]![0]!.nativeKey).not.toBe(nativeKey);
  });
});
