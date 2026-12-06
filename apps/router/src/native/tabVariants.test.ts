import { describe, expect, it } from "vite-plus/test";
import type { OutletTreeSnapshot } from "../history/outletHistory";
import { checkTabCount, tabPopCount } from "./tabVariants";

const entry = (href: string) => ({ nativeKey: href, href, state: {}, status: "committed" }) as never;

const snapshot = (stacks: Record<string, string[]>): OutletTreeSnapshot => ({
  focused: Object.keys(stacks)[0]!,
  outlets: Object.fromEntries(Object.entries(stacks).map(([key, hrefs]) => [key, hrefs.map(entry)])),
});

describe("tapping the selected tab", () => {
  it("pops every screen above a deeper stack's root", () => {
    expect(tabPopCount(snapshot({ "/_tabs/a": ["/a", "/a/1", "/a/1/edit"] }), "/_tabs/a")).toBe(2);
  });

  it("leaves a stack at its root to scroll instead", () => {
    expect(tabPopCount(snapshot({ "/_tabs/a": ["/a"] }), "/_tabs/a")).toBe(0);
  });

  it("does nothing for a tab with no stack yet", () => {
    expect(tabPopCount(snapshot({ "/_tabs/a": ["/a"] }), "/_tabs/b")).toBe(0);
  });

  it("pops one screen from a stack two deep", () => {
    expect(tabPopCount(snapshot({ "/_tabs/a": ["/a", "/a/1"] }), "/_tabs/a")).toBe(1);
  });
});

describe("tab count", () => {
  const tabs = (count: number, hidden: number[] = []) =>
    Array.from({ length: count }, (_, index) => ({ id: `/_tabs/t${index}`, hidden: hidden.includes(index) }));

  it("allows five shown tabs on Android", () => {
    expect(() => checkTabCount("/_tabs", tabs(5), "android")).not.toThrow();
  });

  it("names the layout and its tabs past five on Android", () => {
    expect(() => checkTabCount("/_tabs", tabs(6), "android")).toThrow(
      /\/_tabs shows 6 tabs.*at most 5.*\/_tabs\/t0.*\/_tabs\/t5.*tabHidden/s,
    );
  });

  it("counts a hidden tab once, since it shows while selected", () => {
    expect(() => checkTabCount("/_tabs", tabs(6, [2, 5]), "android")).not.toThrow();
  });

  it("fails five shown tabs plus a hidden one, which makes six when it is selected", () => {
    expect(() => checkTabCount("/_tabs", tabs(6, [5]), "android")).toThrow(
      /selected hidden tab.*\/_tabs\/t4, \/_tabs\/t5 \(hidden, shows while selected\)/s,
    );
  });

  it("leaves iOS to its More tab", () => {
    expect(() => checkTabCount("/_tabs", tabs(7), "ios")).not.toThrow();
  });
});
