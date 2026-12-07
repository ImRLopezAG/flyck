import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { NativeShareRequest, NativeShareResult } from "./specs/Share.nitro";

const native = {
  available: true,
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
import { share } from "./index";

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
