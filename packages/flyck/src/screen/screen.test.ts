import { afterEach, describe, expect, it } from "vite-plus/test";
import type { CaptureEvent } from "../specs/ScreenSecurity.nitro";
import { createRouter } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import { resolveSecure } from "./options";
import { configureScreenSecurity, type ScreenSecurityHost } from "./state";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 10));

function fakeHost(options: { protects?: boolean } = {}) {
  const calls: { blockCapture: boolean; hideSwitcher: boolean }[] = [];
  const listeners = new Set<(event: CaptureEvent) => void>();
  let recording = false;
  const host: ScreenSecurityHost = {
    setSecure: (blockCapture, hideSwitcher) => {
      calls.push({ blockCapture, hideSwitcher });
      return blockCapture && options.protects !== false;
    },
    isRecording: () => recording,
    canDetectRecording: () => true,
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

  it("reads a function's current setting", () => {
    let on = false;
    const option = () => on;
    expect(resolveSecure(option)).toEqual({ blockCapture: false, hideSwitcher: false });
    on = true;
    expect(resolveSecure(option)).toEqual({ blockCapture: true, hideSwitcher: true });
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

  it("follows a secure function when the router invalidates", async () => {
    const fake = fakeHost();
    configureScreenSecurity(fake.host);
    let on = false;
    const root = createRootRoute({ secure: () => on } as never);
    const home = createRoute({ getParentRoute: () => root, path: "/" });
    const router = createRouter({ routeTree: root.addChildren([home]), initialHref: "/" } as never);
    await router.launched;
    await settle();
    expect(fake.calls).toEqual([]);
    on = true;
    await router.invalidate();
    await settle();
    expect(fake.last).toEqual({ blockCapture: true, hideSwitcher: true });
    on = false;
    await router.invalidate();
    await settle();
    expect(fake.last).toEqual({ blockCapture: false, hideSwitcher: false });
    router.disconnect();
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

describe("secure screens across routers and slots", () => {
  const app = (initialHref: string) => {
    const root = createRootRoute();
    const home = createRoute({ getParentRoute: () => root, path: "/" });
    const vault = createRoute({ getParentRoute: () => root, path: "/vault", secure: true } as never);
    return createRouter({ routeTree: root.addChildren([home, vault]), initialHref } as never);
  };

  it("keeps window A's secure screen protected when window B leaves its own", async () => {
    const fake = fakeHost();
    configureScreenSecurity(fake.host);
    const a = app("/vault");
    const b = app("/vault");
    await Promise.all([a.launched, b.launched]);
    await settle();
    expect(fake.last).toEqual({ blockCapture: true, hideSwitcher: true });
    await b.navigate({ to: "/" } as never);
    await settle();
    expect(fake.last).toEqual({ blockCapture: true, hideSwitcher: true });
    await a.navigate({ to: "/" } as never);
    await settle();
    expect(fake.last).toEqual({ blockCapture: false, hideSwitcher: false });
    a.disconnect();
    b.disconnect();
  });

  it("keeps window A's secure screen protected when window B disconnects", async () => {
    const fake = fakeHost();
    configureScreenSecurity(fake.host);
    const a = app("/vault");
    const b = app("/vault");
    await Promise.all([a.launched, b.launched]);
    await settle();
    b.disconnect();
    expect(fake.last).toEqual({ blockCapture: true, hideSwitcher: true });
    a.disconnect();
    expect(fake.last).toEqual({ blockCapture: false, hideSwitcher: false });
  });

  it("protects a secure route showing in a slot", async () => {
    const { attachSlots } = await import("../slots/slotRouter");
    const fake = fakeHost();
    configureScreenSecurity(fake.host);
    const root = createRootRoute();
    const layout = createRoute({ getParentRoute: () => root, id: "_app" } as never);
    const home = createRoute({ getParentRoute: () => layout, path: "/" } as never);
    const router = createRouter({
      routeTree: root.addChildren([(layout as never as { addChildren: (c: unknown[]) => never }).addChildren([home])]),
      initialHref: "/",
    } as never);
    const stub = createRootRoute();
    const plain = createRoute({ getParentRoute: () => stub, path: "plain" } as never);
    const card = createRoute({ getParentRoute: () => stub, path: "card", secure: { screenshots: false } } as never);
    attachSlots(router as never, [["/_app", "detail", stub.addChildren([plain, card]), undefined as never]]);
    await settle();
    await router.navigate({ to: "/plain", slot: "detail" } as never);
    await settle();
    expect(fake.last ?? { blockCapture: false, hideSwitcher: false }).toEqual({
      blockCapture: false,
      hideSwitcher: false,
    });
    await router.navigate({ to: "/card", slot: "detail" } as never);
    await settle();
    expect(fake.last).toEqual({ blockCapture: true, hideSwitcher: false });
    await router.navigate({ to: "/plain", slot: "detail" } as never);
    await settle();
    expect(fake.last).toEqual({ blockCapture: false, hideSwitcher: false });
    router.disconnect();
  });

  it("reports captures of a secure screen when the native module could not block them", async () => {
    const { isBlockingCapture } = await import("./state");
    const fake = fakeHost({ protects: false });
    configureScreenSecurity(fake.host);
    const a = app("/vault");
    await a.launched;
    await settle();
    expect(fake.last).toEqual({ blockCapture: true, hideSwitcher: true });
    expect(isBlockingCapture()).toBe(false);
    a.disconnect();
  });

  it("does not suppress captures when the native module throws", async () => {
    const { isBlockingCapture } = await import("./state");
    const fake = fakeHost();
    configureScreenSecurity({
      ...fake.host,
      setSecure: () => {
        throw new Error("no window");
      },
    });
    const error = console.error;
    console.error = () => {};
    const a = app("/vault");
    await a.launched;
    await settle();
    console.error = error;
    expect(isBlockingCapture()).toBe(false);
    a.disconnect();
  });
});

describe("secure request retry", () => {
  it("asks the native module again after a failed request for the same thing", async () => {
    const { setSecureRequest } = await import("./state");
    let fail = true;
    let calls = 0;
    configureScreenSecurity({
      ...fakeHost().host,
      setSecure: () => {
        calls++;
        if (fail) throw new Error("no window");
        return true;
      },
    });
    const error = console.error;
    console.error = () => {};
    const owner = {};
    setSecureRequest(owner, { blockCapture: true, hideSwitcher: false });
    fail = false;
    setSecureRequest(owner, { blockCapture: true, hideSwitcher: false });
    console.error = error;
    expect(calls).toBe(2);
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

  it("reconciles a recording that started before the hook subscribed, and says when it cannot detect one", async () => {
    const { readRecording } = await import("./useScreenCapture");
    const fake = fakeHost();
    let registered = false;
    configureScreenSecurity({
      ...fake.host,
      // Like Android, the native side learns the current state only once a listener registers.
      isRecording: () => registered,
      addCaptureListener(listener) {
        registered = true;
        return fake.host.addCaptureListener(listener);
      },
    });
    expect(readRecording()).toEqual({ recording: false, available: true });
    const subscription = (await import("./state")).screenSecurityHost()!.addCaptureListener(() => {});
    expect(readRecording()).toEqual({ recording: true, available: true });
    subscription.remove();
    configureScreenSecurity({ ...fake.host, canDetectRecording: () => false });
    expect(readRecording()).toEqual({ recording: false, available: false });
  });
});
