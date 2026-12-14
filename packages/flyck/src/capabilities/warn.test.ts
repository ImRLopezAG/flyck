import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { gateCapability, gateScreenOptions } from "./gate";
import { overrideCapability, resetCapabilityDetection } from "./detect";
import { resetCapabilityWarnings, warnUnsupported } from "./warn";

describe("capability warnings", () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    resetCapabilityWarnings();
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    resetCapabilityDetection();
  });

  it("passes a supported feature through without a warning", () => {
    overrideCapability("headerSearch", true);
    const options = { title: "Notes", headerSearch: { placeholder: "" }, headerSearchText: "" };
    expect(gateScreenOptions(options)).toBe(options);
    expect(gateCapability("headerSearch")).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });

  it("leaves an unsupported feature's options out and warns once naming the version and the PR", () => {
    overrideCapability("headerSearch", false);
    const options = { title: "Notes", headerSearch: { placeholder: "" }, onHeaderSearchTextChange: () => {} };
    expect(gateScreenOptions(options)).toEqual({ title: "Notes" });
    gateScreenOptions(options);
    expect(gateCapability("headerSearch")).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toMatch(/headerSearch needs a nitro-ui-navigation release with it .*0\.6\.0/);
    expect(warn.mock.calls[0]![0]).toContain("https://github.com/margelo/nitro-ui/pull/1254");
  });

  it("preserves a text header and dot badge using stock options without mutating the route", () => {
    overrideCapability("headerItems", false);
    overrideCapability("tabBarOptions", false);
    const options = Object.freeze({ title: "Inbox", headerTitle: "Unread", tabBarBadge: true, tabHidden: true });
    expect(gateScreenOptions(options)).toEqual({ title: "Unread", tabBarBadge: "" });
    expect(gateScreenOptions({ title: "Inbox", headerTitle: () => null, tabBarBadge: 0 })).toEqual({
      title: "Inbox",
      tabBarBadge: 0,
    });
    overrideCapability("headerItems", true);
    overrideCapability("tabBarOptions", true);
    expect(gateScreenOptions(options)).toBe(options);
  });

  it("shows a fullScreen route as a modal when fullScreen is unsupported", () => {
    overrideCapability("fullScreen", false);
    expect(gateScreenOptions({ presentation: "fullScreen" })).toEqual({ presentation: "modal" });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("never warns in a production build", () => {
    vi.stubEnv("NODE_ENV", "production");
    overrideCapability("statusBar", false);
    expect(gateScreenOptions({ statusBarStyle: "light" })).toEqual({});
    warnUnsupported({ id: "statusBar", package: "nitro-ui-navigation", summary: "" });
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("gated screen options at the call site", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    resetCapabilityDetection();
    resetCapabilityWarnings();
  });

  it("renders a headerSearch screen without its search bar, and doesn't throw, on a Nitro UI without it", async () => {
    const { inMatchScope } = await import("../native/screenOptions");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    overrideCapability("headerSearch", false);
    const scope = { matches: [{ id: "/notes", routeId: "/notes", pathname: "/notes", search: {} }] as never };
    const options = { title: "Notes", headerSearch: { param: "q" } };
    for (let render = 0; render < 3; render++) {
      const gated = inMatchScope(options, scope);
      expect(gated.title).toBe("Notes");
      expect(
        Object.keys(gated).filter((key) => key.startsWith("headerSearch") || key.startsWith("onHeaderSearch")),
      ).toEqual([]);
    }
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("passes the search bar to the native screen when Nitro UI has it", async () => {
    const { inMatchScope } = await import("../native/screenOptions");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    overrideCapability("headerSearch", true);
    const scope = {
      matches: [{ id: "/notes", routeId: "/notes", pathname: "/notes", search: { q: "milk" } }] as never,
    };
    expect(inMatchScope({ headerSearch: { param: "q" } }, scope).headerSearchText).toBe("milk");
    expect(warn).not.toHaveBeenCalled();
  });
});
