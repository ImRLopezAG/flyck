import "./register";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { SearchEntry } from "./specs/SearchIndex.nitro";

const native = {
  available: true,
  entries: new Map<string, SearchEntry>(),
  calls: [] as string[],
  index: async (entries: SearchEntry[]) => {
    native.calls.push("index");
    for (const entry of entries) native.entries.set(entry.href, entry);
  },
  remove: async (hrefs: string[]) => {
    native.calls.push("remove");
    for (const href of hrefs) native.entries.delete(href);
  },
  removeAll: async () => {
    native.calls.push("removeAll");
    native.entries.clear();
  },
  openResult: (href: string) => void native.calls.push(`open:${href}`),
  query: async (text: string) => [...native.entries.values()].filter((entry) => entry.title.includes(text)),
};

// Unit tests run without Nitro's native runtime.
vi.mock("./native", () => ({ nativeSearchIndex: () => (native.available ? native : undefined) }));
import { createRootRoute, createRoute, createRouter } from "flyck";
import { forgetIndexed, indexEntries } from "./connect";
import { toEntry } from "./entry";
import { spotlight } from "./index";

const loaders = { count: 0 };

function app() {
  const root = createRootRoute({} as never);
  const home = createRoute({ getParentRoute: () => root, path: "/" } as never);
  const note = createRoute({
    getParentRoute: () => root,
    path: "notes/$id",
    loader: ({ params }: { params: { id: string } }) => {
      loaders.count++;
      return { title: `Note ${params.id}`, body: "Milk and eggs" };
    },
    index: ({ params, loaderData }: { params: { id: string }; loaderData?: { title: string; body: string } }) => ({
      title: loaderData!.title,
      description: loaderData!.body,
      keywords: ["note", params.id],
    }),
  } as never);
  const hidden = createRoute({ getParentRoute: () => root, path: "hidden", index: false } as never);
  const vault = createRoute({ getParentRoute: () => root, path: "vault" } as never);
  const secret = createRoute({
    getParentRoute: () => vault,
    path: "secret",
    index: ({ params }: { params: object }) => ({ title: "Secret", params }),
  } as never);
  const vaultOff = createRoute({ getParentRoute: () => root, path: "off", index: false } as never);
  const offChild = createRoute({
    getParentRoute: () => vaultOff,
    path: "child",
    index: () => ({ title: "Child of an opted-out layout" }),
  } as never);
  const offLayoutOverride = createRoute({
    getParentRoute: () => vaultOff,
    path: "override",
    index: () => ({ title: "Override" }),
  } as never);
  const private_ = createRoute({
    getParentRoute: () => root,
    path: "private",
    linking: false,
    index: () => ({ title: "Private" }),
  } as never);
  const titled = createRoute({
    getParentRoute: () => root,
    path: "about",
    screen: { title: "About us" },
  } as never);
  const untitled = createRoute({ getParentRoute: () => root, path: "plain" } as never);
  const explicitNo = createRoute({
    getParentRoute: () => root,
    path: "skipped",
    index: () => false,
  } as never);
  const expired = createRoute({
    getParentRoute: () => root,
    path: "old",
    index: () => ({ title: "Old", expires: Date.now() - 1000 }),
  } as never);
  const throwing = createRoute({
    getParentRoute: () => root,
    path: "broken",
    index: () => {
      throw new Error("boom");
    },
  } as never);
  void secret;
  return createRouter({
    routeTree: root.addChildren([
      home,
      note,
      hidden,
      vault.addChildren([secret]),
      vaultOff.addChildren([offChild, offLayoutOverride]),
      private_,
      titled,
      untitled,
      explicitNo,
      expired,
      throwing,
    ]),
    linking: { prefixes: ["myapp://"] },
  } as never);
}

let router: ReturnType<typeof app>;

async function visit(href: string) {
  await router.navigate({ href } as never);
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  native.available = true;
  native.entries.clear();
  native.calls = [];
  forgetIndexed();
  router = app();
});

describe("indexing visited pages", () => {
  it("indexes a visited page from its index function, with the loader data and params", async () => {
    await visit("/notes/42");
    expect(native.entries.get("/notes/42")).toEqual({
      href: "/notes/42",
      title: "Note 42",
      description: "Milk and eggs",
      keywords: ["note", "42"],
    });
    expect(await spotlight.query("Note 42")).toHaveLength(1);
  });

  it("indexes the pathname only, never the search or hash, which can carry a token", async () => {
    await visit("/notes/42?token=secret#frag");
    expect([...native.entries.keys()]).toEqual(["/notes/42"]);
    expect(JSON.stringify([...native.entries.values()])).not.toContain("secret");
  });

  it("keeps a route out with index: false, and everything under it", async () => {
    await visit("/hidden");
    await visit("/off/child");
    expect([...native.entries.keys()]).toEqual([]);
  });

  it("keeps a child out of the index even when it has its own index function", async () => {
    await visit("/off/override");
    expect(native.calls).toEqual([]);
  });

  it("leaves out a route its linking excludes from deep links, since the result could not open it", async () => {
    await visit("/private");
    expect(native.calls).toEqual([]);
  });

  it("falls back to the screen title, and skips a page with no title or whose function returns false", async () => {
    await visit("/about");
    await visit("/plain");
    await visit("/skipped");
    expect([...native.entries.keys()]).toEqual(["/about"]);
    expect(native.entries.get("/about")?.title).toBe("About us");
  });

  it("does not index an entry that has already expired", async () => {
    await visit("/old");
    expect(native.calls).toEqual([]);
  });

  it("survives an index function that throws", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await visit("/broken");
    expect(native.calls).toEqual([]);
    warn.mockRestore();
  });

  it("sends a page visited again unchanged only once", async () => {
    await visit("/notes/1");
    await visit("/about");
    await visit("/notes/1");
    expect(native.calls.filter((call) => call === "index")).toHaveLength(2);
  });

  it("does nothing without the native module", async () => {
    native.available = false;
    await visit("/notes/42");
    expect(native.calls).toEqual([]);
  });
});

describe("spotlight.index, remove and removeAll", () => {
  it("indexes a typed target and removes it again", async () => {
    await spotlight.index({ to: "/notes/$id", params: { id: "7" }, title: "Seven", keywords: ["x"] } as never);
    expect(native.entries.get("/notes/7")).toMatchObject({ href: "/notes/7", title: "Seven", keywords: ["x"] });
    await spotlight.remove({ to: "/notes/$id", params: { id: "7" } } as never);
    expect(native.entries.size).toBe(0);
  });

  it("re-indexes a removed page when it is added again", async () => {
    const target = { to: "/notes/$id", params: { id: "7" }, title: "Seven" } as never;
    await spotlight.index(target);
    await spotlight.remove({ to: "/notes/$id", params: { id: "7" } } as never);
    await spotlight.index(target);
    expect(native.entries.has("/notes/7")).toBe(true);
  });

  it("treats an entry past its expiry as removed", async () => {
    await spotlight.index({ to: "/notes/$id", params: { id: "8" }, title: "Eight" } as never);
    await spotlight.index({
      to: "/notes/$id",
      params: { id: "8" },
      title: "Eight",
      expires: new Date(Date.now() - 1),
    } as never);
    expect(native.entries.has("/notes/8")).toBe(false);
  });

  it("refuses a route its linking excludes", async () => {
    await expect(spotlight.index({ to: "/private", title: "Private" } as never)).rejects.toThrow("linking: false");
    expect(native.calls).toEqual([]);
  });

  it("removeAll clears the index, and a call without the native module throws", async () => {
    await spotlight.index({ to: "/about", title: "About" } as never);
    await spotlight.removeAll();
    expect(native.entries.size).toBe(0);
    native.available = false;
    await expect(spotlight.removeAll()).rejects.toThrow("native module");
  });
});

describe("toEntry", () => {
  it("drops a blank title, bounds long text and converts dates to epoch milliseconds", () => {
    expect(toEntry("/a", { title: "  " })).toBeUndefined();
    const at = new Date(2_000_000_000_000);
    const entry = toEntry("/a", { title: "x".repeat(900), keywords: ["", "ok"], expires: at }, 1)!;
    expect(entry.title).toHaveLength(500);
    expect(entry.keywords).toEqual(["ok"]);
    expect(entry.expiresAt).toBe(2_000_000_000_000);
  });
});

it("makes duplicate indexing callers await the same failure and allows retry", async () => {
  let fail!: (error: Error) => void;
  const index = vi.spyOn(native, "index").mockImplementationOnce(
    () =>
      new Promise<void>((_, reject) => {
        fail = reject;
      }),
  );
  const entry = { href: "/pending", title: "Pending", keywords: [] };
  const first = indexEntries([entry]);
  const second = indexEntries([entry]);
  const results = Promise.allSettled([first, second]);
  fail(new Error("native write"));
  expect((await results).map((result) => result.status)).toEqual(["rejected", "rejected"]);
  await indexEntries([entry]);
  expect(native.entries.get(entry.href)).toEqual(entry);
  expect(index).toHaveBeenCalledTimes(2);
  index.mockRestore();
});

it("compares only the last revision of each href in a batch with the index", async () => {
  const original = { href: "/x", title: "A", keywords: [] };
  const changed = { ...original, title: "B" };
  await indexEntries([original]);
  await indexEntries([changed, original]);
  expect(native.entries.get("/x")).toEqual(original);
  expect(native.calls).toEqual(["index"]);

  await indexEntries([original]);
  expect(native.calls).toEqual(["index"]);

  await indexEntries([original, changed]);
  expect(native.entries.get("/x")).toEqual(changed);
  expect(native.calls).toEqual(["index", "index"]);
});

it("keeps a newer signature cached when an older write fails", async () => {
  let fail!: (error: Error) => void;
  const index = vi.spyOn(native, "index").mockImplementationOnce(
    () =>
      new Promise<void>((_, reject) => {
        fail = reject;
      }),
  );
  const old = indexEntries([{ href: "/pending", title: "Old", keywords: [] }]);
  const rejected = expect(old).rejects.toThrow("old write");
  const newer = { href: "/pending", title: "New", keywords: [] };
  await indexEntries([newer]);
  fail(new Error("old write"));
  await rejected;
  await indexEntries([newer]);
  expect(index).toHaveBeenCalledTimes(2);
  index.mockRestore();
});
