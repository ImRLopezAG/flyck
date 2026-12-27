import { act, create } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createOutletTree } from "../history/outletHistory";
import type { AnyFlyck } from "../router/createRouter";
import { focusedEntries } from "../native/events";
import {
  resetPreventionWarning,
  ScreenContext,
  useScreenPrevention,
  usePreventRemove,
  type PreventRemoveData,
} from "./screenEvents";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Blocker = (args: { action: string; nextLocation: { href: string } }) => boolean;

/** A router with the default options (`navigationFixes` off) whose history records its blockers. */
function stubRouter(onBeforeRemove?: (event: { preventDefault: () => void }) => void) {
  const blockers = new Set<Blocker>();
  const snapshot = {
    outlets: {
      main: [
        { nativeKey: "a", href: "/a", status: "committed" },
        { nativeKey: "b", href: "/b", status: "committed" },
      ],
    },
  };
  const router = {
    navigationFixes: false,
    routesById: { route: { options: { onBeforeRemove } } },
    outlets: { snapshot: () => snapshot, subscribe: () => () => {} },
    isFocused: () => true,
    history: {
      block: (options: { blockerFn: Blocker }) => {
        blockers.add(options.blockerFn);
        return () => blockers.delete(options.blockerFn);
      },
      go: vi.fn(),
    },
  };
  const back = () => [...blockers].some((blocker) => blocker({ action: "BACK", nextLocation: { href: "/a" } }));
  return { router: router as unknown as AnyFlyck, blockers, back };
}

function Prevent(props: { prevent: boolean; onPrevent: () => void }) {
  usePreventRemove(props.prevent, props.onPrevent);
  return null;
}

function Screen(props: {
  router: AnyFlyck;
  native: ((prevent: boolean, callback: (event: { data: { action: object } }) => void) => void) | undefined;
  children?: unknown;
}) {
  const screen = useScreenPrevention({
    router: props.router,
    nativeKey: "b",
    leaf: { routeId: "route" } as never,
    dispatch: () => {},
    nativePreventRemove: props.native,
  });
  return <ScreenContext.Provider value={screen}>{props.children as never}</ScreenContext.Provider>;
}

describe("removal prevention with the router's default options", () => {
  beforeEach(() => resetPreventionWarning());
  afterEach(() => vi.restoreAllMocks());

  it("blocks a router back and sets native prevention while usePreventRemove is active", async () => {
    const { router, back } = stubRouter();
    const onPrevent = vi.fn();
    const native = vi.fn();
    await act(async () => {
      create(
        <Screen router={router} native={native}>
          <Prevent prevent onPrevent={onPrevent} />
        </Screen>,
      );
    });
    expect(native.mock.calls.at(-1)![0]).toBe(true);
    expect(back()).toBe(true);
    expect(onPrevent).toHaveBeenCalledTimes(1);
  });

  it("lets a back through once prevention is off", async () => {
    const { router, back } = stubRouter();
    const native = vi.fn();
    await act(async () => {
      create(
        <Screen router={router} native={native}>
          <Prevent prevent={false} onPrevent={() => {}} />
        </Screen>,
      );
    });
    expect(native.mock.calls.at(-1)![0]).toBe(false);
    expect(back()).toBe(false);
  });

  it("asks a route's onBeforeRemove on a router back", async () => {
    const onBeforeRemove = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    const { router, back } = stubRouter(onBeforeRemove);
    const native = vi.fn();
    await act(async () => {
      create(<Screen router={router} native={native} />);
    });
    expect(native.mock.calls.at(-1)![0]).toBe(true);
    expect(back()).toBe(true);
    expect(onBeforeRemove).toHaveBeenCalledTimes(1);
  });

  it("still blocks a router back, and warns once, when nitro-ui-navigation lacks native prevention", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { router, back } = stubRouter();
    await act(async () => {
      create(
        <Screen router={router} native={undefined}>
          <Prevent prevent onPrevent={() => {}} />
        </Screen>,
      );
    });
    expect(back()).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toContain("usePreventRemove");
  });
});

describe("an attempt approved later", () => {
  const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  /** `/` beneath the tabs; `/feed/1` in the feed tab and `/notes/7` in the focused notes tab. */
  async function openNotes(onAttempt: (data: PreventRemoveData) => void) {
    const tree = createOutletTree({
      root: { id: "main", root: "/" },
      tabs: [
        { id: "feed", root: "/feed" },
        { id: "notes", root: "/notes" },
      ],
      resolve: (href) => ({
        outlet: href.startsWith("/feed") ? "feed" : href.startsWith("/notes") ? "notes" : "main",
        ancestors: [],
        modal: href === "/sheet",
      }),
    });
    const history = tree.history();
    const open = (href: string) => {
      history.push(href, undefined, { ignoreBlocker: true });
      tree.commit(history.location.state.__TSR_key!, []);
    };
    open("/feed/1");
    open("/notes/7");
    const visible = (outlet: string) => {
      const snapshot = tree.snapshot();
      return outlet === "main" || (outlet === snapshot.focused && snapshot.outlets.main!.at(-1)!.host === true);
    };
    const router = {
      routesById: {},
      outlets: tree,
      isFocused: (key: string) => focusedEntries(tree.snapshot(), visible).some((entry) => entry.nativeKey === key),
      history,
    } as unknown as AnyFlyck;
    const nativeKey = tree.snapshot().outlets.notes!.at(-1)!.nativeKey;
    const dispatch = vi.fn();
    let attemptNatively: ((event: { data: { action: object } }) => void) | undefined;
    function Notes() {
      const screen = useScreenPrevention({
        router,
        nativeKey,
        leaf: undefined,
        dispatch,
        nativePreventRemove: (_prevent, callback) => (attemptNatively = callback),
      });
      return (
        <ScreenContext.Provider value={screen}>
          <PreventWith onPrevent={onAttempt} />
        </ScreenContext.Provider>
      );
    }
    await act(async () => {
      create(<Notes />);
    });
    const stacks = () =>
      Object.fromEntries(
        Object.entries(tree.snapshot().outlets).map(([id, entries]) => [
          id,
          entries.map((entry) => (entry.host ? "<tabs>" : entry.href)),
        ]),
      );
    return { tree, history, open, stacks, dispatch, attemptNatively: () => attemptNatively!({ data: { action: {} } }) };
  }

  function PreventWith(props: { onPrevent: (data: PreventRemoveData) => void }) {
    usePreventRemove(true, props.onPrevent);
    return null;
  }

  const untouched = { main: ["/", "<tabs>"], feed: ["/feed", "/feed/1"], notes: ["/notes", "/notes/7"] };

  it("removes the screen while it is still shown", async () => {
    let attempt: PreventRemoveData | undefined;
    const { history, stacks } = await openNotes((data) => (attempt = data));
    await act(async () => {
      history.back();
      await flush();
    });
    expect(stacks()).toEqual(untouched);
    await act(async () => attempt!.proceed());
    expect(stacks()).toEqual({ ...untouched, notes: ["/notes"] });
  });

  it("does nothing while another tab is selected, and removes the screen once its tab is back", async () => {
    let attempt: PreventRemoveData | undefined;
    const { tree, history, stacks } = await openNotes((data) => (attempt = data));
    await act(async () => {
      history.back();
      await flush();
    });
    await act(async () => {
      tree.tabSelected("feed");
      attempt!.proceed();
      await flush();
    });
    expect(stacks()).toEqual(untouched);
    await act(async () => {
      tree.tabSelected("notes");
      attempt!.proceed();
      await flush();
    });
    expect(stacks()).toEqual({ ...untouched, notes: ["/notes"] });
  });

  it("does nothing while a modal covers the screen", async () => {
    let attempt: PreventRemoveData | undefined;
    const { history, open, stacks } = await openNotes((data) => (attempt = data));
    await act(async () => {
      history.back();
      await flush();
    });
    await act(async () => {
      open("/sheet");
      attempt!.proceed();
      await flush();
    });
    expect(stacks()).toEqual({ ...untouched, main: ["/", "<tabs>", "/sheet"] });
  });

  it("does nothing when another tab is selected while the approved removal waits its turn", async () => {
    const { tree, history, stacks } = await openNotes(({ proceed }) => {
      // The attempt is still being decided, so the removal waits behind it.
      proceed();
      tree.tabSelected("feed");
    });
    await act(async () => {
      history.back();
      await flush();
    });
    expect(tree.snapshot().focused).toBe("feed");
    expect(stacks()).toEqual(untouched);
  });

  it("a native attempt does nothing while another tab is selected", async () => {
    let attempt: PreventRemoveData | undefined;
    const { tree, dispatch, attemptNatively } = await openNotes((data) => (attempt = data));
    await act(async () => {
      attemptNatively();
      await flush();
    });
    await act(async () => {
      tree.tabSelected("feed");
      attempt!.proceed();
    });
    expect(dispatch).not.toHaveBeenCalled();
    await act(async () => {
      tree.tabSelected("notes");
      attempt!.proceed();
    });
    expect(dispatch).toHaveBeenCalledTimes(1);
  });
});
