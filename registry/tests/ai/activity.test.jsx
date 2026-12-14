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
mock.module("nitro-ui-renderer", () => ({ Text: "text" }));
mock.module("flyck/kit", () => ({ useScaledFontSize: () => (size) => size }));
mock.module("@flyck/ui", () => ({
  ProgressView: "progress",
  List: ({ data, renderItem, keyExtractor }) => (
    <list>
      {data.map((item, index) => (
        <slot key={keyExtractor(item)}>{renderItem({ item, index })}</slot>
      ))}
    </list>
  ),
}));
mock.module("../../ai/ai-common", () => ({ Copy: "text", Disclosure: "disclosure", MarkdownView: "markdown" }));
mock.module("../../ai/ai-code-block", () => ({ CodeBlock: "code" }));
mock.module("../../ai/layout", () => ({ Stack: "stack", Row: "row" }));
mock.module("../../ai/theme", () => ({ useColors: () => ({}) }));
mock.module("../../ai/button", () => ({ Button: "button" }));
mock.module("../../ai/separator", () => ({ Separator: "separator" }));

mock.module("../../ai/input", () => ({ Input: "input" }));
mock.module("../../ai/switch", () => ({ Switch: "switch" }));
mock.module("../../ai/card", () => ({
  Card: "card",
  CardHeader: "header",
  CardTitle: "title",
  CardDescription: "description",
  CardContent: "content",
  CardFooter: "footer",
}));
mock.module("../../ai/sheet", () => ({
  Sheet: "sheet",
  SheetHeader: "header",
  SheetTitle: "title",
  SheetContent: "content",
  SheetTrigger: "trigger",
}));

const { Plan } = await import("../../ai/ai-plan");
const { Context } = await import("../../ai/ai-context");
const { Task } = await import("../../ai/ai-task");
const { ModelSelector } = await import("../../ai/ai-model-selector");
const { Subagent } = await import("../../ai/ai-subagent");
const { FileTree } = await import("../../ai/ai-file-tree");
const { Checkpoint } = await import("../../ai/ai-checkpoint");
const { Terminal } = await import("../../ai/ai-terminal");
const { StackTrace } = await import("../../ai/ai-stack-trace");
const { TestResults } = await import("../../ai/ai-test-results");
const { ChainOfThought } = await import("../../ai/ai-chain-of-thought");
const { Reasoning } = await import("../../ai/ai-reasoning");
const { Queue } = await import("../../ai/ai-queue");

function render(element) {
  let tree;
  act(() => {
    tree = create(element);
  });
  const button = (label) =>
    tree.root
      .findAllByType("button")
      .find((node) => node.props.accessibilityLabel === label || node.props.children === label)?.props;
  return { tree, button, press: (label) => act(button(label).onPress), close: () => act(() => tree.unmount()) };
}

test("checkpoint requires fresh confirmation after cancellation or replacement", () => {
  const restore = mock();
  const checkpoint = (id) => <Checkpoint id={id} label="Save" onRestore={restore} />;
  const { tree, button, press, close } = render(checkpoint("A"));
  press("Restore");
  const stale = button("Confirm restore").onPress;
  press("Cancel");
  press("Restore");
  act(stale);
  const previous = button("Confirm restore").onPress;
  act(() => tree.update(checkpoint("B")));
  act(previous);
  expect(restore).not.toHaveBeenCalled();
  press("Restore");
  const confirm = button("Confirm restore").onPress;
  act(() => {
    confirm();
    confirm();
  });
  expect(restore.mock.calls).toEqual([["B"]]);
  close();
});

test("tree flattens expanded branches and keeps selected file through collapse", () => {
  const onSelect = mock();
  const dir = { id: "dir", name: "src", children: [{ id: "a", name: "main.ts" }] };
  dir.children.push(dir);
  const { button, press, close } = render(<FileTree nodes={[dir]} onSelect={onSelect} />);
  const file = "main.ts, file, level 2";
  expect(button(file)).toBeUndefined();
  press("src, folder, collapsed, level 1");
  press(file);
  press("src, folder, expanded, level 1");
  expect(button(file)).toBeUndefined();
  press("src, folder, collapsed, level 1");
  expect(button(file).selected).toBe(true);
  expect(onSelect.mock.calls).toEqual([["a"]]);
  close();
});

test("terminal bounds history and rows, drops ANSI, OSC links and direction controls", () => {
  const lines = [
    { id: "1", text: "removed" },
    { id: "2", text: "\x1b]8;;https://invalid\x1b\\\x1b[31mred\x1b[0m\u202e!" },
    { id: "3", text: "z".repeat(5000) },
  ];
  const { tree, close } = render(<Terminal lines={lines} maxLines={2} />);
  const rows = tree.root.findByType("list").findAllByType("text");
  expect(rows.map((row) => row.props.children)).toEqual(["red!", "z".repeat(4096) + "…"]);
  close();
});

test("stack traces show only app labels and numeric locations", () => {
  const frames = [
    { id: "/home/name/key", line: "secret" },
    { id: "lib", line: 5, column: 1, args: "password" },
  ];
  const { tree, close } = render(<StackTrace frames={frames} publicLabels={new Map([["lib", "API"]])} />);
  expect(tree.root.findByType("code").props.code).toBe("#1 [redacted]\n#2 API:5:1");
  close();
});

test("public event fields are selected explicitly and reasoning passes only public summary", () => {
  const step = { id: "a", summary: "Checked", status: "completed", durationMs: 12, internal: "private" };
  const { tree, close } = render(
    <stack>
      <ChainOfThought publicSteps={[step]} />
      <Reasoning publicSummary="Done" internal="private" streaming />
    </stack>,
  );
  expect(JSON.stringify(tree.toJSON())).not.toContain("private");
  expect(tree.root.findByType("markdown").props).toEqual({ children: "Done", streaming: true, renderer: undefined });
  expect(tree.root.findAllByType("text").map((t) => t.props.children)).toEqual(["Checked", "completed · 12 ms"]);
  close();
});

test("failure filter groups results and expansion shows one diagnostic at a time", () => {
  const results = [
    { id: "1", suite: "A", name: "first", status: "failed", diagnostic: "a" },
    { id: "2", suite: "B", name: "second", status: "passed", diagnostic: "b" },
  ];
  const { tree, press, button, close } = render(<TestResults results={results} />);
  press("first · failed");
  press("second · passed");
  expect(tree.root.findByType("code").props.code).toBe("b");
  press("Show failures only");
  expect(button("second · passed")).toBeUndefined();
  expect(tree.root.findAllByType("code")).toHaveLength(0);
  close();
});

test("queue only moves between pending neighbors and sends stable IDs to the app", () => {
  const items = ["running", "pending", "pending", "failed"].map((status, i) => ({
    id: String(i),
    summary: "Item " + i,
    status,
  }));
  const callback = mock();
  const { button, press, close } = render(
    <Queue items={items} onMove={callback} onCancel={callback} onRetry={callback} />,
  );
  expect(button("Move Item 1 up").disabled).toBe(true);
  expect(button("Cancel Item 3")).toBeUndefined();
  press("Move Item 1 down");
  press("Cancel Item 0");
  press("Retry Item 3");
  expect(callback.mock.calls).toEqual([["1", "down"], ["0"], ["3"]]);
  close();
});

test("model search includes provider names and emits only model IDs", () => {
  const select = mock();
  const models = [
    { id: "a", name: "One", provider: "Blue" },
    { id: "b", name: "Two", provider: "Green" },
  ];
  const { tree, button, press, close } = render(<ModelSelector models={models} value="a" onValueChange={select} />);
  const sheet = tree.root.findByType("sheet");
  act(() => sheet.props.onOpenChange(true));
  act(() => tree.root.findByType("input").props.onChangeText("gREEN"));
  expect(button("Blue, One")).toBeUndefined();
  press("Green, Two");
  expect(select.mock.calls).toEqual([["b"]]);
  expect(sheet.props.open).toBe(false);
  expect(tree.root.findByType("input").props.value).toBe("");
  close();
});

test("unknown context does not render a bar, over-limit usage stays visible", () => {
  const { tree, close } = render(<Context used={123} limit={0} />);
  expect(tree.root.findAllByType("progress")).toHaveLength(0);
  act(() => tree.update(<Context used={123} limit={100} />));
  expect(tree.root.findByType("progress").props.value).toBe(1);
  expect(tree.root.findByType("trigger").props.children).toContain("123%");
  close();
});

test("local task check does not override actor or task progress", () => {
  const task = { id: "t", summary: "Review", status: "running", durationMs: 15 };
  const actor = { id: "a", summary: "Peer", status: "running", events: [task] };
  const check = mock();
  const { tree, close } = render(
    <stack>
      <Task task={task} onCheckedChange={check} progress={0.25} />
      <Subagent actors={[actor]} />
    </stack>,
  );
  act(() => tree.root.findByType("switch").props.onCheckedChange(true));
  expect(check.mock.calls).toEqual([["t", true]]);
  expect(tree.root.findByType("progress").props.value).toBe(0.25);
  expect(
    tree.root
      .findByType("sheet")
      .findByType("list")
      .findAllByType("text")
      .map((row) => row.props.children),
  ).toEqual(["Review", "running · 15 ms"]);
  close();
});

test("edits and approvals are explicit and carry the current plan version", () => {
  const edit = mock(),
    approve = mock();
  const plan = (version, approved = false) => (
    <Plan
      title="Release"
      version={version}
      approved={approved}
      sections={[{ id: "a", title: "Notes", body: "Draft" }]}
      onEdit={edit}
      onApprove={approve}
    />
  );
  const { tree, button, press, close } = render(plan("1"));
  press("Edit Notes");
  expect(edit.mock.calls).toEqual([["1", "a"]]);
  expect(approve).not.toHaveBeenCalled();
  act(() => tree.update(plan("2")));
  press("Approve version 2");
  expect(approve.mock.calls).toEqual([["2"]]);
  act(() => tree.update(plan("2", true)));
  expect(button("Approve version 2")).toBeUndefined();
  close();
});
