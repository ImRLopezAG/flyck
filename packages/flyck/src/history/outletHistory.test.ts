import { describe, expect, it, vi } from "vite-plus/test";
import { createOutletTree, type OutletTreeOptions } from "./outletHistory";

const options: OutletTreeOptions = {
  tabs: [
    { id: "a", root: "/s/demo/a" },
    { id: "b", root: "/s/demo/b" },
  ],
  slots: [{ id: "player", root: "/s/demo/player" }],
  resolve(href) {
    const [, , space, tab, id] = href.split("?")[0]!.split("/");
    const root = `/s/${space}/${tab}`;
    return { outlet: tab!, ancestors: id === undefined ? [] : [root] };
  },
};

function hrefs(tree: ReturnType<typeof createOutletTree>, outlet: string) {
  return tree.snapshot().outlets[outlet]!.map((entry) => entry.href);
}

describe("outlet tree history", () => {
  it("a throwing tree listener doesn't keep later listeners from running", () => {
    const tree = createOutletTree(options);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const later = vi.fn();
    tree.subscribe(() => {
      throw new Error("boom");
    });
    tree.subscribe(later);
    tree.history().push("/s/demo/a/1");
    expect(later).toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("pushing on the focused tab adds one entry with a new key", () => {
    const tree = createOutletTree(options);
    const history = tree.history();
    const before = tree.snapshot().outlets.a![0]!;
    history.push("/s/demo/a/1");
    const outlet = tree.snapshot().outlets.a!;
    expect(outlet.map((entry) => entry.href)).toEqual(["/s/demo/a", "/s/demo/a/1"]);
    expect(outlet[1]!.nativeKey).not.toBe(before.nativeKey);
    expect(history.location.href).toBe("/s/demo/a/1");
  });

  it("a native pop of two entries removes them, notifies once, and leaves other tabs alone", () => {
    const tree = createOutletTree(options);
    const history = tree.history();
    history.push("/s/demo/b/9");
    history.push("/s/demo/a/1");
    tree.commit(history.location.state.__TSR_key!, []);
    history.push("/s/demo/a/2");
    tree.commit(history.location.state.__TSR_key!, []);
    const listener = vi.fn();
    history.subscribe(listener);
    tree.nativePopped("a", 2);
    expect(hrefs(tree, "a")).toEqual(["/s/demo/a"]);
    expect(hrefs(tree, "b")).toEqual(["/s/demo/b", "/s/demo/b/9"]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(history.location.href).toBe("/s/demo/a");
  });

  it("selecting another tab moves the location there and keeps both stacks", () => {
    const tree = createOutletTree(options);
    const history = tree.history();
    history.push("/s/demo/a/1");
    tree.commit(history.location.state.__TSR_key!, []);
    tree.tabSelected("b");
    expect(history.location.href).toBe("/s/demo/b");
    expect(hrefs(tree, "a")).toEqual(["/s/demo/a", "/s/demo/a/1"]);
    tree.tabSelected("a");
    expect(history.location.href).toBe("/s/demo/a/1");
  });

  it("a native pop while a router push is pending cancels it and lands on the revealed entry", () => {
    const tree = createOutletTree(options);
    const history = tree.history();
    history.push("/s/demo/a/1");
    tree.commit(history.location.state.__TSR_key!, []);
    history.push("/s/demo/a/2");
    tree.nativePopped("a", 1);
    expect(hrefs(tree, "a")).toEqual(["/s/demo/a"]);
    expect(history.location.href).toBe("/s/demo/a");
  });

  it("navigating the player slot changes only its outlet", () => {
    const tree = createOutletTree(options);
    const main = tree.history();
    const player = tree.history({ slot: "player" });
    const mainListener = vi.fn();
    main.subscribe(mainListener);
    player.push("/s/demo/player/queue");
    expect(hrefs(tree, "player")).toEqual(["/s/demo/player", "/s/demo/player/queue"]);
    expect(main.location.href).toBe("/s/demo/a");
    expect(player.location.href).toBe("/s/demo/player/queue");
    expect(mainListener).not.toHaveBeenCalled();
  });

  it("back at the root of an outlet does not notify", () => {
    const tree = createOutletTree(options);
    const history = tree.history();
    const listener = vi.fn();
    history.subscribe(listener);
    expect(history.canGoBack()).toBe(false);
    history.back();
    history.go(-1);
    expect(listener).not.toHaveBeenCalled();
    expect(hrefs(tree, "a")).toEqual(["/s/demo/a"]);
  });

  it("a search-only replace keeps the entry's native key", () => {
    const tree = createOutletTree(options);
    const history = tree.history();
    history.push("/s/demo/a/1");
    const key = tree.snapshot().outlets.a![1]!.nativeKey;
    history.replace("/s/demo/a/1?tab=notes");
    const entry = tree.snapshot().outlets.a![1]!;
    expect(entry.nativeKey).toBe(key);
    expect(entry.href).toBe("/s/demo/a/1?tab=notes");
  });

  it("a replace to another route gets a new native key", () => {
    const tree = createOutletTree(options);
    const history = tree.history();
    history.push("/s/demo/a/1");
    const key = tree.snapshot().outlets.a![1]!.nativeKey;
    history.replace("/s/demo/a/2");
    expect(tree.snapshot().outlets.a![1]!.nativeKey).not.toBe(key);
  });

  it("a navigation to a never-visited tab's detail focuses it with the list beneath", () => {
    const tree = createOutletTree(options);
    const history = tree.history();
    history.push("/s/demo/b/7");
    expect(tree.snapshot().focused).toBe("b");
    expect(hrefs(tree, "b")).toEqual(["/s/demo/b", "/s/demo/b/7"]);
    expect(history.location.href).toBe("/s/demo/b/7");
  });

  it("a navigation to an entry already in the target tab pops back to it", () => {
    const tree = createOutletTree(options);
    const history = tree.history();
    history.push("/s/demo/b/7");
    history.push("/s/demo/a/1");
    history.push("/s/demo/b");
    expect(hrefs(tree, "b")).toEqual(["/s/demo/b"]);
    expect(tree.snapshot().focused).toBe("b");
  });

  it("a newer push in the same outlet supersedes a pending one", () => {
    const tree = createOutletTree(options);
    const history = tree.history();
    history.push("/s/demo/a/1");
    history.push("/s/demo/a/2");
    expect(hrefs(tree, "a")).toEqual(["/s/demo/a", "/s/demo/a/2"]);
  });

  it("committing an entry stores its matches", () => {
    const tree = createOutletTree(options);
    const history = tree.history();
    history.push("/s/demo/a/1");
    const matches = [{ routeId: "/s/$space/a/$id" }];
    tree.commit(history.location.state.__TSR_key!, matches);
    const entry = tree.snapshot().outlets.a![1]!;
    expect(entry.status).toBe("committed");
    expect(entry.matches).toBe(matches);
  });

  it("a pending replace keeps the replaced entry, with its matches, until it commits", () => {
    const tree = createOutletTree(options);
    const history = tree.history();
    history.push("/s/demo/a/1");
    const matches = [{ routeId: "/s/$space/a/$id" }];
    tree.commit(history.location.state.__TSR_key!, matches);
    const shown = tree.snapshot().outlets.a![1]!;
    history.replace("/s/demo/a/2");
    const replacement = tree.snapshot().outlets.a![1]!;
    expect(replacement.status).toBe("pending");
    expect(replacement.replacing?.nativeKey).toBe(shown.nativeKey);
    expect(replacement.replacing?.matches).toBe(matches);
  });

  it("a native pop during a pending replace removes the shown screen, not one more", () => {
    const tree = createOutletTree(options);
    const history = tree.history();
    for (const id of [1, 2]) {
      history.push(`/s/demo/a/${id}`);
      tree.commit(history.location.state.__TSR_key!, []);
    }
    history.replace("/s/demo/a/5");
    tree.nativePopped("a", 1);
    expect(hrefs(tree, "a")).toEqual(["/s/demo/a", "/s/demo/a/1"]);
  });

  it("a replace to another tab's route lands in that tab and cancels nothing shown", () => {
    const tree = createOutletTree(options);
    const history = tree.history();
    history.replace("/s/demo/b/7");
    expect(tree.snapshot().focused).toBe("b");
    expect(hrefs(tree, "b")).toEqual(["/s/demo/b", "/s/demo/b/7"]);
    expect(hrefs(tree, "a")).toEqual(["/s/demo/a"]);
    expect(history.location.href).toBe("/s/demo/b/7");
  });
});

describe("outlet history blockers", () => {
  const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  it("an unguarded slot runs immediately while the primary history waits for a blocker", async () => {
    const tree = createOutletTree(options);
    const main = tree.history();
    const player = tree.history({ slot: "player" });
    const blocked = vi.fn(() => new Promise<boolean>(() => {}));
    main.block({ blockerFn: blocked, enableBeforeUnload: false });
    main.push("/s/demo/a/1");
    await flush();
    main.push("/s/demo/a/2");
    for (let index = 1; index <= 8; index++) player.push(`/s/demo/player/${index}`);
    expect(player.location.href).toBe("/s/demo/player/8");
    expect(main.location.href).toBe("/s/demo/a");
    expect(blocked).toHaveBeenCalledOnce();
  });

  it.each(["push", "replace", "back", "go"] as const)(
    "applies queued %s requests in order with zero, one, three or forty blockers",
    async (method) => {
      const root = "/s/demo/a";
      const hrefAt = (index: number) => (index === 0 ? root : `${root}/${index}`);
      const step = method === "go" ? 2 : 1;
      const pops = method === "back" || method === "go";
      for (const size of [1, 12, 100]) {
        for (const blockerCount of [0, 1, 3, 40]) {
          for (const asynchronous of [false, true]) {
            const tree = createOutletTree(options);
            const history = tree.history();
            if (pops) {
              for (let index = 1; index <= size * step; index++) {
                history.push(hrefAt(index));
                tree.commit(history.location.state.__TSR_key!, []);
              }
            }
            const landed: string[] = [];
            history.subscribe(() => {
              landed.push(history.location.href);
              tree.commit(history.location.state.__TSR_key!, []);
            });
            const blockers = Array.from({ length: blockerCount }, () => {
              const seen: string[] = [];
              history.block({
                blockerFn: ({ nextLocation }) => {
                  seen.push(nextLocation.href);
                  return asynchronous ? Promise.resolve(false) : false;
                },
                enableBeforeUnload: false,
              });
              return seen;
            });
            const expected = Array.from({ length: size }, (_, index) =>
              hrefAt(pops ? (size - index - 1) * step : index + 1),
            );
            for (const href of expected) {
              if (method === "back") history.back();
              else if (method === "go") history.go(-step);
              else history[method](href);
            }
            await flush();
            const scenario = `${size} requests, ${blockerCount} blockers, async=${asynchronous}`;
            expect(landed, scenario).toEqual(expected);
            expect(history.location.href, scenario).toBe(expected.at(-1));
            for (const seen of blockers) expect(seen, scenario).toEqual(expected);
          }
        }
      }
    },
  );

  it("a blocker stops back and push, and an unblocked navigation goes ahead", async () => {
    const tree = createOutletTree(options);
    const history = tree.history();
    history.push("/s/demo/a/1");
    tree.commit(history.location.state.__TSR_key!, []);
    const seen: string[] = [];
    let block = true;
    const stop = history.block({
      blockerFn: ({ action, nextLocation }) => {
        seen.push(`${action} ${nextLocation.pathname}`);
        return block;
      },
      enableBeforeUnload: false,
    });
    history.back();
    history.push("/s/demo/a/2");
    await flush();
    expect(hrefs(tree, "a")).toEqual(["/s/demo/a", "/s/demo/a/1"]);
    expect(seen).toEqual(["BACK /s/demo/a", "PUSH /s/demo/a/2"]);
    block = false;
    history.back();
    await flush();
    expect(hrefs(tree, "a")).toEqual(["/s/demo/a"]);
    stop();
  });

  it("a navigation made while a blocker decides waits its turn, and a stale back finds nowhere to go", async () => {
    const tree = createOutletTree(options);
    const history = tree.history();
    history.push("/s/demo/a/1");
    tree.commit(history.location.state.__TSR_key!, []);
    let decide!: (blocked: boolean) => void;
    const stop = history.block({
      blockerFn: ({ action }) => (action === "BACK" ? new Promise<boolean>((resolve) => (decide = resolve)) : false),
      enableBeforeUnload: false,
    });
    history.back();
    // Made while the back waits on the blocker: it runs only after the back.
    history.push("/s/demo/a/2", undefined, { ignoreBlocker: true });
    await flush();
    expect(hrefs(tree, "a")).toEqual(["/s/demo/a", "/s/demo/a/1"]);
    decide(false);
    await flush();
    expect(hrefs(tree, "a")).toEqual(["/s/demo/a", "/s/demo/a/2"]);
    stop();
    // Two backs queued from a stack two deep: the second finds the root and does nothing.
    const second = tree.history({ slot: "player" });
    second.push("/s/demo/player/queue");
    tree.commit(second.location.state.__TSR_key!, []);
    const hold = second.block({ blockerFn: () => Promise.resolve(false), enableBeforeUnload: false });
    second.back();
    hold();
    second.back();
    await flush();
    expect(hrefs(tree, "player")).toEqual(["/s/demo/player"]);
  });

  it("queues a back requested at the root behind an earlier blocked push", async () => {
    const tree = createOutletTree(options);
    const history = tree.history();
    const stop = history.block({ blockerFn: async () => false, enableBeforeUnload: false });
    history.push("/s/demo/a/1");
    history.back();
    await flush();
    expect(hrefs(tree, "a")).toEqual(["/s/demo/a"]);
    stop();
  });

  it("a blocker that throws lets later navigations run", async () => {
    const tree = createOutletTree(options);
    const history = tree.history();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const stop = history.block({
      blockerFn: () => {
        stop();
        throw new Error("boom");
      },
      enableBeforeUnload: false,
    });
    history.push("/s/demo/a/1");
    history.push("/s/demo/a/2");
    await flush();
    expect(hrefs(tree, "a")).toEqual(["/s/demo/a", "/s/demo/a/2"]);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
