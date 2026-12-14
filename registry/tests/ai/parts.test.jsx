/** @jsxRuntime classic */
/** @jsx react.createElement */
import { expect, mock, test } from "bun:test";
import { createRequire } from "node:module";

const fromUI = createRequire(new URL("../../../packages/ui/package.json", import.meta.url));
const react = fromUI("react");
const { act, create } = fromUI("react-test-renderer");
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
mock.module("react", () => react);
const jsx = fromUI("react/jsx-runtime");
const dev = fromUI("react/jsx-dev-runtime");
mock.module("react/jsx-runtime", () => jsx);
mock.module("react/jsx-dev-runtime", () => dev);
mock.module("nitro-ui-renderer", () => ({ ScrollViewContent: "content" }));
mock.module("@flyck/ui", () => ({ ScrollView: "scroll" }));
mock.module("../../ai/ai-common", () => ({ Copy: "text", Disclosure: "disclosure" }));
mock.module("../../ai/layout", () => ({ Stack: "stack", Row: "row" }));
mock.module("../../ai/theme", () => ({ useColors: () => ({}) }));
mock.module("../../ai/button", () => ({ Button: "button" }));
mock.module("../../ai/sheet", () => ({
  Sheet: ({ open, children, onOpenChange }) => (
    <sheet onOpenChange={onOpenChange}>{open === false ? children[0] : children}</sheet>
  ),
  SheetContent: "content",
  SheetHeader: "header",
  SheetTitle: "title",
  SheetTrigger: "trigger",
}));

const { Confirmation } = await import("../../ai/ai-confirmation");
const { InlineCitation } = await import("../../ai/ai-inline-citation");
const { groupSources } = await import("../../ai/ai-sources");
const { Suggestions } = await import("../../ai/ai-suggestion");
const { Tool } = await import("../../ai/ai-tool");

function render(element) {
  let tree;
  act(() => {
    tree = create(element);
  });
  return tree;
}

test("approvals require fresh review, dismiss silently, bind to one exact ID and cannot replay", () => {
  const submit = mock();
  const proposal = (id, parameters = "draft") => (
    <Confirmation call={{ id, name: "Publish", parameters }} onDecision={submit} />
  );
  const tree = render(proposal("a"));
  const press = (title) =>
    tree.root.findAllByType("button").find((node) => node.props.children === title).props.onPress;
  act(press("Review Publish"));
  const stale = press("Approve");
  act(() => tree.root.findByType("sheet").props.onOpenChange(false));
  act(stale);
  act(press("Review Publish"));
  const previous = press("Approve");
  act(() => tree.update(proposal("a", "different")));
  expect(tree.root.findAllByType("button")).toHaveLength(1);
  act(press("Review Publish"));
  act(previous);
  expect(submit).not.toHaveBeenCalled();
  const deny = press("Deny");
  const approve = press("Approve");
  act(() => {
    deny();
    approve();
  });
  expect(submit.mock.calls).toEqual([["a", false]]);
  act(() => tree.update(proposal("b")));
  act(press("Review Publish"));
  act(press("Approve"));
  expect(submit.mock.calls).toEqual([
    ["a", false],
    ["b", true],
  ]);
  act(() => tree.update(proposal("c", "spoof\u202ename")));
  expect(tree.root.findAllByType("button")).toHaveLength(0);
  act(() => tree.unmount());
});

test("citations number unique HTTPS sources, reject ambiguous URLs and open only on request", () => {
  const invalid = [
    "http://a",
    "https://a@b",
    "https://user:pass@a",
    "https://a\\@b",
    "https://a\n.com",
    "javascript:alert(1)",
    "file:///a",
    "//a",
    "https://a:99999/",
    "https://a/\u202e",
  ];
  const sources = invalid.map((url, index) => ({ id: String(index), title: "Fake", url }));
  sources.push(
    { id: "a", url: "https://Example.com", title: "Example", excerpt: "One" },
    { id: "b", url: "https://example.com/", title: "Secondary", excerpt: "Two" },
  );
  const { entries, byId } = groupSources(sources);
  expect(entries).toHaveLength(1);
  expect([...entries[0].excerpts]).toEqual(["One", "Two"]);
  expect(byId.get("a")).toBe(byId.get("b"));
  const open = mock();
  const tree = render(
    <InlineCitation sources={sources} onOpen={open} spans={[{ text: "Claim", sourceIds: ["a", "b", "missing"] }]} />,
  );
  expect(tree.root.findAllByType("trigger").map((node) => node.props.children)).toEqual(["[1]", "Sources (1)"]);
  expect(open).not.toHaveBeenCalled();
  act(tree.root.findAllByType("button")[0].props.onPress);
  expect(open.mock.calls).toEqual([["https://example.com/"]]);
  act(() => tree.unmount());
});

test("suggestions require presses and tool states only display bounded text", () => {
  const select = mock();
  const tree = render(<Suggestions prompts={["Ask", "Ask", " "]} onSelect={select} />);
  expect(select).not.toHaveBeenCalled();
  act(tree.root.findByType("button").props.onPress);
  expect(select.mock.calls).toEqual([["Ask"]]);
  for (const status of ["partial", "running", "result", "failed", "cancelled"]) {
    act(() => tree.update(<Tool tool={{ name: "Run", status, input: "x".repeat(9000), output: "<script/>" }} />));
    expect(tree.root.findAllByType("button")).toHaveLength(0);
    expect(tree.root.findAllByType("text")[1].props.children.length).toBe(8193);
    expect(tree.root.findAllByType("text")[3].props.children).toBe("<script/>");
  }
  act(() => tree.unmount());
});
