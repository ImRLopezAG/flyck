/** @jsxRuntime classic */
/** @jsx react.createElement */
import { expect, mock, test } from "bun:test";
import { createRequire } from "node:module";
import { motionHosts } from "../motion";
import { ChatSession } from "../../ai/ai-session";

const fromUI = createRequire(new URL("../../../packages/ui/package.json", import.meta.url));
const react = fromUI("react");
const { act, create } = fromUI("react-test-renderer");
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const jsx = fromUI("react/jsx-runtime");
const dev = fromUI("react/jsx-dev-runtime");
mock.module("react", () => react);
mock.module("react/jsx-runtime", () => jsx);
mock.module("react/jsx-dev-runtime", () => dev);
mock.module("flyck/motion", () => motionHosts(react.createElement, "view"));
mock.module("flyck/kit", () => ({ useScaledFontSize: () => (n) => n, useAccessibility: () => ({}) }));
mock.module("nitro-ui-renderer", () => ({
  Text: "text",
  View: "view",
  ScrollViewContent: "content",
  useKeyboardInset: () => 240,
  useSafeAreaInsets: () => ({ bottom: 24 }),
}));
mock.module("@flyck/ui", () => ({
  ScrollView: "scroll",
  TextField: "input",
  List: ({ data, renderItem }) => <list>{data.map((item) => renderItem({ item }))}</list>,
}));
mock.module("../../ai/layout", () => ({ Stack: "stack", Row: "row" }));
mock.module("../../ai/theme", () => ({ useColors: () => ({}) }));
mock.module("../../ai/button", () => ({ Button: "button" }));
mock.module("../../ai/sheet", () => ({
  Sheet: "sheet",
  SheetHeader: "header",
  SheetTitle: "title",
  SheetTrigger: "trigger",
  SheetContent: "content",
}));
const { Chat } = await import("../../ai/ai-chat");

function transport() {
  const calls = [];
  const provider = (request) => new Promise((resolve, reject) => calls.push({ ...request, resolve, reject }));
  return { provider, calls };
}
const file = { id: "f1", name: "One", status: "ready" };

test("stop invalidates callbacks before abort, retry replaces only the reply, and late settlement is inert", async () => {
  const session = new ChatSession([{ id: "turn-1", role: "assistant", parts: [] }]);
  const { provider, calls } = transport();
  expect(session.send(provider, "  ", [])).toBe(false);
  for (const status of ["failed", "uploading"])
    expect(session.send(provider, "wait", [{ ...file, status }])).toBe(false);
  expect(session.send(provider, "", [file])).toBe(true);
  expect(session.send(provider, "twice", [])).toBe(false);
  const first = calls[0];
  first.text("partial");
  first.signal.addEventListener("abort", () => first.text("late"));
  session.stop();
  expect(first.signal.aborted).toBe(true);
  expect(session.snapshot().messages.at(-1).parts).toEqual([{ type: "text", text: "partial" }]);
  session.retry(provider);
  session.retry(provider);
  expect(calls).toHaveLength(2);
  expect(calls[1].messages).toEqual(first.messages);
  expect(first.messages[1].id).not.toBe("turn-1");
  first.reject(new Error("stale"));
  await Promise.resolve();
  expect(session.snapshot().busy).toBe(true);
  calls[1].text("a");
  calls[1].text("b");
  calls[1].resolve();
  await Promise.resolve();
  calls[1].text("late");
  expect(session.snapshot().messages.at(-1)).toMatchObject({ parts: [{ type: "text", text: "ab" }], status: "done" });
  expect(session.snapshot().retryable).toBe(false);
});

test("a proposal requires a live reply, immutable parameters and a single explicit decision", () => {
  const session = new ChatSession();
  const { provider, calls } = transport();
  session.send(provider, "action", []);
  const id = session.snapshot().messages.at(-1).id;
  const call = { id: "call", name: "save", parameters: "A", decision: "approved" };
  calls[0].part({ type: "confirmation", call });
  call.parameters = "B";
  calls[0].part({ type: "confirmation", call });
  expect(session.snapshot().messages.at(-1).parts).toEqual([
    { type: "confirmation", call: { name: "save", id: "call", parameters: "A" } },
  ]);
  const submit = mock();
  session.decide("stale", "call", true, submit);
  session.decide(id, "other", true, submit);
  session.decide(id, "call", false, submit);
  session.decide(id, "call", true, submit);
  expect(submit.mock.calls).toEqual([["call", false]]);
  session.stop();
});

test("native composer keeps the next draft, failed replies can retry, and unmount aborts transport", async () => {
  const { provider, calls } = transport();
  const sent = mock();
  const attachments = { files: [file], pick: mock(), remove: mock(), sent };
  let tree;
  act(() => {
    tree = create(<Chat provider={provider} attachments={attachments} />);
  });
  const button = (label) => tree.root.findAllByType("button").find((node) => node.props.children === label).props;
  const input = () => tree.root.findByType("input").props;
  expect(tree.root.findAllByType("stack")[0].props.layout.paddingBottom).toBe(264);
  expect(input().onSubmit).toBeUndefined();
  expect(input().multiline.maxLines).toBe(6);
  act(button("Send").onPress);
  expect(sent.mock.calls).toEqual([[["f1"]]]);
  act(() => input().onChangeText("next draft"));
  act(() => calls[0].text("<script>literal</script>"));
  expect(tree.root.findAllByType("text").some((n) => n.props.children === "<script>literal</script>")).toBe(true);
  await act(async () => calls[0].reject(new Error("secret")));
  expect(JSON.stringify(tree.toJSON())).not.toContain("secret");
  act(button("Retry").onPress);
  expect(input().value).toBe("next draft");
  act(() => tree.update(<Chat provider={provider} keyboard="route" markdown="markdown" />));
  act(() => calls[1].text("new reply"));
  expect(tree.root.findByType("markdown").props).toMatchObject({ streaming: true, children: "new reply" });
  expect(tree.root.findAllByType("stack")[0].props.layout.paddingBottom).toBe(0);
  act(() => tree.unmount());
  expect(calls[1].signal.aborted).toBe(true);
});

test("only public fields reach the next request, including when a provider emits untyped events", async () => {
  const session = new ChatSession();
  const { provider, calls } = transport();
  session.send(provider, "hello", []);
  for (const event of [
    null,
    { type: "reasoning", text: "private" },
    { type: "public-summary", summary: "public", raw: "private" },
    { type: "confirmation", call: null },
    { type: "text", text: {} },
    { type: "sources", sources: [null] },
    { type: "tool", tool: { status: "running", name: "Search", secret: "private" } },
  ])
    calls[0].part(event);
  calls[0].resolve();
  await Promise.resolve();
  session.send(provider, "continue", []);
  expect(JSON.stringify(calls[1].messages)).not.toContain("private");
  expect(calls[1].messages[1].parts[0]).toEqual({ type: "public-summary", summary: "public" });
  session.stop();
});

test("sent file snapshots exclude local fields and survive upload cleanup on retry", () => {
  const session = new ChatSession();
  const { provider, calls } = transport();
  const upload = { ...file, uri: "file:///private", mediaType: "text/plain", sizeBytes: 42 };
  session.send(provider, "check", [upload]);
  upload.id = "reused";
  upload.name = "new";
  session.stop();
  session.retry(provider);
  for (const request of calls) {
    expect(request.messages[0].parts[0].file).toEqual({ ...file, mediaType: "text/plain", sizeBytes: 42 });
  }
  session.stop();
});

test("unsupported tool states cannot enter the next provider request", async () => {
  const session = new ChatSession();
  const { provider, calls } = transport();
  session.send(provider, "check", []);
  calls[0].part({ type: "tool", tool: { name: "Search", status: "pending" } });
  calls[0].text("done");
  calls[0].resolve();
  await Promise.resolve();
  session.send(provider, "continue", []);
  expect(calls[1].messages[1].parts).toEqual([{ type: "text", text: "done" }]);
  session.stop();
});
