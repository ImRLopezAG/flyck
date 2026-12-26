import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { IncomingShare, NativeShareRequest, NativeShareResult } from "./specs/Share.nitro";

const native = {
  available: true,
  incoming: undefined as IncomingShare | undefined,
  listener: undefined as ((share: IncomingShare) => void) | undefined,
  takeIncoming() {
    const share = native.incoming;
    native.incoming = undefined;
    return share;
  },
  setIncomingListener(listener: ((share: IncomingShare) => void) | undefined) {
    native.listener = listener;
  },
  requests: [] as NativeShareRequest[],
  result: { completed: true, activity: "com.apple.UIKit.activity.Mail" } as NativeShareResult,
  share: async (request: NativeShareRequest) => {
    native.requests.push(request);
    return native.result;
  },
};

// Unit tests run without Nitro's native runtime.
vi.mock("./native", () => ({ nativeShare: () => (native.available ? native : undefined) }));
import { createRootRoute, createRoute, createRouter } from "flyck";
import { onIncomingShare, share, takeIncomingShare } from "./index";

function app(prefixes: string[] = ["myapp://", "https://example.com/"]) {
  const root = createRootRoute({} as never);
  const home = createRoute({ getParentRoute: () => root, path: "/" } as never);
  const note = createRoute({
    getParentRoute: () => root,
    path: "notes/$id",
    linking: { universal: true },
  } as never);
  const settings = createRoute({ getParentRoute: () => root, path: "settings" } as never);
  const billing = createRoute({
    getParentRoute: () => root,
    path: "settings/billing",
    linking: false,
  } as never);
  return createRouter({
    routeTree: root.addChildren([home, note, settings, billing]),
    linking: { prefixes },
  } as never);
}

beforeEach(() => {
  native.available = true;
  native.requests = [];
  native.result = { completed: true, activity: "com.apple.UIKit.activity.Mail" };
  app();
});

describe("share a route", () => {
  it("shares the route's universal link and resolves to what the sheet reports", async () => {
    const result = await share({
      to: "/notes/$id",
      params: { id: "42" },
      title: "A note",
      message: "Look at this",
    } as never);
    expect(native.requests).toEqual([
      {
        title: "A note",
        message: "Look at this",
        url: "https://example.com/notes/42",
        files: [],
        excludedActivities: [],
      },
    ]);
    expect(result).toEqual({ completed: true, activity: "com.apple.UIKit.activity.Mail" });
  });

  it("keeps the search and hash in the link", async () => {
    await share({ to: "/notes/$id", params: { id: "7" }, search: { q: "x" }, hash: "top" } as never);
    expect(native.requests[0]!.url).toBe("https://example.com/notes/7?q=x#top");
  });

  it("refuses a route that did not opt in, since its link would not open the app", async () => {
    await expect(share({ to: "/settings" } as never)).rejects.toThrow("linking: { universal: true }");
    await expect(share({ to: "/settings/billing" } as never)).rejects.toThrow("linking: { universal: true }");
    expect(native.requests).toEqual([]);
  });

  it("needs an https domain among the linking prefixes", async () => {
    app(["myapp://"]);
    await expect(share({ to: "/notes/$id", params: { id: "1" } } as never)).rejects.toThrow("domains");
    expect(native.requests).toEqual([]);
  });

  it("does not take a route and a URL together", async () => {
    await expect(share({ to: "/notes/$id", params: { id: "1" }, url: "https://x.test" } as never)).rejects.toThrow(
      "both",
    );
  });
});

describe("share a URL and files", () => {
  it("passes the URL, files and excluded activities through and resolves to the result", async () => {
    native.result = { completed: false };
    const result = await share({
      url: "https://example.com/report",
      files: ["/data/files/report.pdf", "file:///data/cache/chart.png"],
      excludedActivities: ["print"],
    });
    expect(native.requests).toEqual([
      {
        url: "https://example.com/report",
        files: ["/data/files/report.pdf", "file:///data/cache/chart.png"],
        excludedActivities: ["print"],
      },
    ]);
    expect(result).toEqual({ completed: false });
  });

  it("passes a path inside the app's folder to the native side, which resolves it like transfers do", async () => {
    await share({ files: ["lab/share.html", "./reports/../report.pdf"] });
    expect(native.requests[0]?.files).toEqual(["lab/share.html", "report.pdf"]);
  });

  it("refuses a relative path that leaves the app's folder, and an empty share", async () => {
    for (const file of ["../secrets.db", "../../lab/x.txt", "lab/../../outside.txt", "..", "", "."]) {
      await expect(share({ files: [file] })).rejects.toThrow("inside the app's folder");
    }
    await expect(share({})).rejects.toThrow("Nothing to share");
    expect(native.requests).toEqual([]);
  });

  it("needs the native module", async () => {
    native.available = false;
    await expect(share({ url: "https://example.com" })).rejects.toThrow("native module");
  });
});

describe("anchor", () => {
  it("sends a view's frame in the window, or a rectangle as given", async () => {
    await share({
      url: "https://example.com",
      anchor: { getFrameInWindow: () => ({ x: 10, y: 20, width: 30, height: 40 }) },
    });
    expect(native.requests.at(-1)?.anchor).toEqual({ x: 10, y: 20, width: 30, height: 40 });
    await share({ url: "https://example.com", anchor: { x: 1, y: 2, width: 3, height: 4 } });
    expect(native.requests.at(-1)?.anchor).toEqual({ x: 1, y: 2, width: 3, height: 4 });
  });

  it("leaves it out without one, or when the view is not laid out", async () => {
    await share({ url: "https://example.com", anchor: null });
    expect(native.requests.at(-1)).not.toHaveProperty("anchor");
    await share({ url: "https://example.com", anchor: { x: Number.NaN, y: 0, width: 0, height: 0 } });
    expect(native.requests.at(-1)).not.toHaveProperty("anchor");
  });
});

describe("incoming shares", () => {
  const sample: IncomingShare = { id: "a", text: "hello", files: [], mimeTypes: [] };

  it("takes a waiting share once", () => {
    native.incoming = sample;
    expect(takeIncomingShare()).toEqual(sample);
    expect(takeIncomingShare()).toBeUndefined();
  });

  it("tells a listener of each share and takes it, until stopped", () => {
    const seen: IncomingShare[] = [];
    const stop = onIncomingShare((share) => seen.push(share));
    native.incoming = sample;
    native.listener?.(sample);
    expect(seen).toEqual([sample]);
    expect(takeIncomingShare()).toBeUndefined();
    stop();
    expect(native.listener).toBeUndefined();
  });
});

it("delivers incoming shares to independent subscriptions until each stops", () => {
  const sample: IncomingShare = { id: "a", text: "hello", files: [], mimeTypes: [] };
  const seen: string[] = [];
  const listener = (share: IncomingShare) => seen.push(share.id);
  const first = onIncomingShare(listener);
  const second = onIncomingShare(listener);
  native.listener?.(sample);
  expect(seen).toEqual(["a", "a"]);
  first();
  first();
  native.listener?.(sample);
  expect(seen).toEqual(["a", "a", "a"]);
  second();
  expect(native.listener).toBeUndefined();
});
