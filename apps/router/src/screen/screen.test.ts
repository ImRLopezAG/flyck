import { afterEach, describe, expect, it } from "vite-plus/test";
import type { CaptureEvent } from "../specs/ScreenSecurity.nitro";
import { createRouter } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import { resolveSecure } from "./options";
import { configureScreenSecurity, type ScreenSecurityHost } from "./state";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 10));

function fakeHost() {
  const calls: { blockCapture: boolean; hideSwitcher: boolean }[] = [];
  const listeners = new Set<(event: CaptureEvent) => void>();
  let recording = false;
  const host: ScreenSecurityHost = {
    setSecure: (blockCapture, hideSwitcher) => void calls.push({ blockCapture, hideSwitcher }),
    isRecording: () => recording,
    addCaptureListener(listener) {
      listeners.add(listener);
      return { remove: () => void listeners.delete(listener) };
    },
  };
  return {
    host,
    calls,
    listeners,
    get last() {
      return calls.at(-1);
    },
    emit(event: CaptureEvent) {
      if (event.kind === "recording") recording = event.active;
      for (const listener of listeners) listener(event);
    },
  };
}

afterEach(() => configureScreenSecurity(undefined));

describe("secure option", () => {
  it("reads true as blocking capture and hiding the switcher", () => {
    expect(resolveSecure(true)).toEqual({ blockCapture: true, hideSwitcher: true });
  });

  it("reads the object form, where screenshots false blocks and the switcher defaults to none", () => {
    expect(resolveSecure({ screenshots: false, switcher: "blur" })).toEqual({ blockCapture: true, hideSwitcher: true });
    expect(resolveSecure({ screenshots: false })).toEqual({ blockCapture: true, hideSwitcher: false });
    expect(resolveSecure({ switcher: "blur" })).toEqual({ blockCapture: false, hideSwitcher: true });
  });

  it("reads false and nothing as no restriction", () => {
    expect(resolveSecure(false)).toEqual({ blockCapture: false, hideSwitcher: false });
    expect(resolveSecure(undefined)).toEqual({ blockCapture: false, hideSwitcher: false });
  });
});

describe("secure screens", () => {
  const build = () => {
    const root = createRootRoute();
    const home = createRoute({ getParentRoute: () => root, path: "/" });
    const vault = createRoute({ getParentRoute: () => root, path: "/vault", secure: true } as never);
    const blur = createRoute({
      getParentRoute: () => root,
      path: "/blur",
      secure: { switcher: "blur" },
    } as never);
    return createRouter({ routeTree: root.addChildren([home, vault, blur]), initialHref: "/" } as never);
  };

  it("asks for a secure screen only while a secure route is visible, and lifts it on leaving", async () => {
    const fake = fakeHost();
    configureScreenSecurity(fake.host);
    const router = build();
    await router.launched;
    await settle();
    // The launch screen asks for nothing, so the native module is not touched.
    expect(fake.calls).toEqual([]);
    await router.navigate({ to: "/vault" } as never);
    await settle();
    expect(fake.last).toEqual({ blockCapture: true, hideSwitcher: true });
    await router.navigate({ to: "/blur" } as never);
    await settle();
    expect(fake.last).toEqual({ blockCapture: false, hideSwitcher: true });
    await router.navigate({ to: "/" } as never);
    await settle();
    expect(fake.last).toEqual({ blockCapture: false, hideSwitcher: false });
  });

  it("lifts the restriction when the router is destroyed", async () => {
    const fake = fakeHost();
    configureScreenSecurity(fake.host);
    const router = build();
    await router.launched;
    await router.navigate({ to: "/vault" } as never);
    await settle();
    router.disconnect();
    expect(fake.last).toEqual({ blockCapture: false, hideSwitcher: false });
  });
});

describe("screen capture", () => {
  it("reports screenshots and recordings, and not those of a screen that blocks capture", async () => {
    const { mockScreenSecurity } = await import("./mockScreenSecurity");
    const { setBlockingCapture } = await import("./state");
    const { createElement } = await import("react");
    const { renderToString } = await import("react-dom/server");
    const mock = mockScreenSecurity();
    const seen: string[] = [];
    // Effects do not run in a server render, so subscribe the way the hook's effect does.
    const { screenSecurityHost, isBlockingCapture } = await import("./state");
    const subscription = screenSecurityHost()!.addCaptureListener((event) => {
      if (!isBlockingCapture()) seen.push(event.kind);
    });
    mock.screenshot();
    mock.record(true);
    setBlockingCapture(true);
    mock.screenshot();
    setBlockingCapture(false);
    mock.record(false);
    subscription.remove();
    expect(seen).toEqual(["screenshot", "recording", "recording"]);
    const { useScreenCapture } = await import("./useScreenCapture");
    mock.record(true);
    const Probe = () => createElement("span", null, String(useScreenCapture().recording));
    expect(renderToString(createElement(Probe))).toContain("true");
    mock.restore();
  });
});
