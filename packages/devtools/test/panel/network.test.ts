import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { NetworkCommand, NetworkState } from "../../src/networkProtocol";

import { mockCommand, renderNetwork, replayLabel, replayLine } from "../../src/plugin/panel/network";

/** Just enough DOM for the panel: no layout, events are clicks only. */
class FakeNode {
  children: (FakeNode | string)[] = [];
  dataset: Record<string, string> = {};
  style = { cssText: "" };
  listeners: (() => void)[] = [];
  value = "";
  [key: string]: unknown;
  constructor(readonly tagName: string) {}
  get textContent(): string {
    return this.children.map((child) => (typeof child === "string" ? child : child.textContent)).join("");
  }
  set textContent(text: string) {
    this.children = text === "" ? [] : [text];
  }
  append(...nodes: (FakeNode | string)[]) {
    for (const node of nodes) {
      this.children.push(node);
      if (this.tagName === "select" && typeof node !== "string" && this.value === "") this.value = node.value;
    }
  }
  replaceChildren(...nodes: (FakeNode | string)[]) {
    this.children = [];
    this.append(...nodes);
  }
  setAttribute(name: string, value: string) {
    this[name] = value;
  }
  addEventListener(_type: string, listener: () => void) {
    this.listeners.push(listener);
  }
  click() {
    for (const listener of this.listeners) listener();
  }
  *walk(): Generator<FakeNode> {
    for (const child of this.children)
      if (typeof child !== "string") {
        yield child;
        yield* child.walk();
      }
  }
  querySelector(selector: string) {
    const [, key, value] = /^\[data-(\w+)="([^"]+)"\]$/.exec(selector)!;
    for (const node of this.walk()) if (node.dataset[key!] === value) return node;
    return null;
  }
  all(key: string, value: string) {
    return [...this.walk()].filter((node) => node.dataset[key] === value);
  }
}

const state = (overrides: Partial<NetworkState> = {}): NetworkState => ({
  captures: [],
  mocks: [],
  dropped: 0,
  ...overrides,
});

let root: FakeNode;
beforeEach(() => {
  vi.stubGlobal("document", { createElement: (tag: string) => new FakeNode(tag) });
  root = new FakeNode("div");
});
afterEach(() => vi.unstubAllGlobals());

const render = (value: NetworkState | undefined, send: (command: NetworkCommand) => void = () => {}) =>
  renderNetwork(root as unknown as HTMLElement, value, send);
const input = (name: string) => root.querySelector(`[data-input="${name}"]`)!;
const button = (name: string) => root.querySelector(`[data-action="${name}"]`)!;
const output = (name: string) => root.querySelector(`[data-output="${name}"]`)!;

describe("network panel", () => {
  it("keeps the form's nodes and typed values across frequent snapshots", () => {
    render(undefined);
    expect(output("network-notice").textContent).toMatch(/No app connected/);
    const url = input("network-url");
    const body = input("network-body");
    url.value = "https://api.example.com/notes";
    body.value = '{"draft":true}';
    for (let index = 0; index < 5; index++)
      render(
        state({
          captures: [
            { id: `c${index}`, method: "GET", url: "https://x.dev/a", at: 0, state: "pending", replay: "allowed" },
          ],
        }),
      );
    expect(input("network-url")).toBe(url);
    expect(input("network-url").value).toBe("https://api.example.com/notes");
    expect(input("network-body").value).toBe('{"draft":true}');
    expect(root.all("table", "network-captures")).toHaveLength(1);
  });

  it("sends a mock the form describes to the latest target, and explains what it will not send", () => {
    const first = vi.fn();
    const latest = vi.fn();
    render(state(), first);
    render(state(), latest);
    input("network-url").value = "https://x.dev/a?token=1";
    button("network-mock").click();
    expect(output("network-form").textContent).toMatch(/credential/);
    input("network-url").value = " https://x.dev/a ";
    input("network-body").value = "{not json";
    button("network-mock").click();
    expect(output("network-form").textContent).toMatch(/JSON/);
    input("network-body").value = '{"ok":true}';
    input("network-status").value = "418";
    button("network-mock").click();
    expect(output("network-form").textContent).toBe("");
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledWith({
      type: "network",
      action: "mock",
      method: "GET",
      url: "https://x.dev/a",
      status: 418,
      contentType: "application/json",
      body: '{"ok":true}',
    });
  });

  it("lists mocks and requests, offering replay only where the app allows it", () => {
    const send = vi.fn();
    render(
      state({
        mocks: [
          {
            id: "m1",
            method: "GET",
            url: "https://x.dev/a",
            status: 200,
            contentType: "text/plain",
            bodyLength: 4,
            hits: 2,
          },
        ],
        captures: [
          { id: "c1", method: "GET", url: "https://x.dev/a", at: 0, state: "ok", status: 200, replay: "allowed" },
          { id: "c2", method: "POST", url: "https://x.dev/b", at: 0, state: "ok", status: 201, replay: "unsafeMethod" },
        ],
        dropped: 3,
        rejected: "tooManyMocks",
      }),
      send,
    );
    expect(output("network-notice").textContent).toMatch(/at most 20 mock rules/);
    expect(output("network-mocks").textContent).toMatch(/4 chars/);
    expect(output("network-captures").textContent).toMatch(/only GET requests are replayed/);
    expect(output("network-captures").textContent).toMatch(/3 dropped/);
    const replays = root.all("action", "network-replay");
    expect(replays).toHaveLength(1);
    replays[0]!.click();
    button("network-unmock").click();
    button("network-clear-mocks").click();
    button("network-clear-captures").click();
    expect(send.mock.calls.map(([command]) => command)).toEqual([
      { type: "network", action: "replay", captureId: "c1" },
      { type: "network", action: "unmock", id: "m1" },
      { type: "network", action: "clearMocks" },
      { type: "network", action: "clearCaptures" },
    ]);

    render(
      state({
        captures: [{ id: "c1", method: "GET", url: "https://x.dev/a", at: 0, state: "ok", replay: "allowed" }],
        replay: { captureId: "c1", state: "running" },
      }),
      send,
    );
    expect(root.all("action", "network-replay")[0]!.disabled).toBe(true);
  });

  it("shows the app's unavailability honestly", () => {
    render(state({ unavailable: "Network inspection runs in development only." }));
    expect(output("network-notice").textContent).toMatch(/development only/);
    expect(output("network-captures").textContent).toBe("No requests yet.");
  });
});

describe("network panel text", () => {
  it("describes replays and replay refusals", () => {
    expect(replayLine(undefined)).toBe("");
    expect(replayLine(state({ replay: { captureId: "c", state: "done", status: 200, durationMs: 12.4 } }))).toBe(
      "Replay answered 200 in 12 ms. The body is not read.",
    );
    expect(replayLine(state({ replay: { captureId: "c", state: "denied", reason: "redirected" } }))).toMatch(
      /redirected/,
    );
    expect(replayLabel({ replay: "allowed" })).toBeUndefined();
    expect(replayLabel({ replay: "hasBody" })).toMatch(/body/);
  });

  it("validates the mock form before sending", () => {
    const form = { method: "GET", url: "https://x.dev/a", status: "200", contentType: "text/plain", body: "" };
    expect(mockCommand({ ...form, url: "" })).toEqual({ error: "Enter the exact URL to mock." });
    expect(mockCommand({ ...form, status: "99" })).toEqual({ error: "Status must be 200–599." });
    expect(mockCommand({ ...form, url: "ftp://x.dev" })).toMatchObject({ error: expect.stringMatching(/http/) });
    expect(mockCommand({ ...form, method: "HEAD", body: "ignored" })).toMatchObject({
      command: { method: "HEAD", body: "" },
    });
  });
});
