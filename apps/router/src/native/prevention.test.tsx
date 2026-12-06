import { act, create } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { AnyNitroRouter } from "../router/createRouter";
import { resetPreventionWarning, ScreenContext, useScreenPrevention, usePreventRemove } from "./screenEvents";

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
  return { router: router as unknown as AnyNitroRouter, blockers, back };
}

function Prevent(props: { prevent: boolean; onPrevent: () => void }) {
  usePreventRemove(props.prevent, props.onPrevent);
  return null;
}

function Screen(props: {
  router: AnyNitroRouter;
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
