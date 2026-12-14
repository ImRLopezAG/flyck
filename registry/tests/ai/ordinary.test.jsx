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
mock.module("nitro-ui-renderer", () => ({ Text: "text", View: "view" }));
mock.module("@flyck/ui", () => ({ List: "list" }));
mock.module("flyck/kit", () => ({
  useScaledFontSize: () => (value) => value,
  useAccessibility: () => ({ reduceMotion: true }),
}));
mock.module("flyck/motion", () => ({ Motion: { View: "motion" }, motionPresets: { fade: {} } }));
mock.module("../../ai/ai-common", () => ({ Copy: "text" }));
mock.module("../../ai/layout", () => ({ Stack: "stack", Row: "row" }));
mock.module("../../ai/theme", () => ({ useColors: () => ({}) }));
mock.module("../../ai/button", () => ({ Button: "button" }));
mock.module("../../ai/input", () => ({ Input: "input" }));

const { Attachment } = await import("../../ai/ai-attachment");
const { MessageScroller } = await import("../../ai/ai-message-scroller");
const { Message } = await import("../../ai/ai-message-shell");
const { Questionnaire } = await import("../../ai/ai-questionnaire");
const { CodeBlock } = await import("../../ai/ai-code-block");

function render(element, createNodeMock = () => null) {
  let tree;
  act(() => {
    tree = create(element, { createNodeMock });
  });
  return {
    tree,
    press: (title) => {
      const button = tree.root.findAllByType("button").find((node) => node.props.children === title);
      act(() => {
        button.props.onPress();
      });
    },
  };
}

test("preserves the original code, defers highlighting and supports bounded line selection", () => {
  const code = "a\r\nb\nc\n";
  const copy = mock();
  const highlight = mock(() => <text>Highlighted</text>);
  const sample = (streaming) => <CodeBlock code={code} streaming={streaming} onCopy={copy} highlight={highlight} />;
  const { tree, press } = render(sample(true));
  expect(highlight).not.toHaveBeenCalled();
  press("Copy");
  expect(copy).toHaveBeenCalledWith(code);
  act(() => tree.update(sample(false)));
  expect(highlight).toHaveBeenCalledTimes(1);
  press("Select lines");
  const change = (index, value) => act(() => tree.root.findAllByType("input")[index].props.onChangeText(value));
  change(0, "2");
  press("Copy");
  expect(copy).toHaveBeenCalledTimes(1);
  change(1, "3");
  press("Copy");
  expect(copy).toHaveBeenLastCalledWith("b\nc");
  act(() => tree.unmount());
});

test("follows a growing last row and keyboard resize only while reading the bottom", () => {
  const list = { scrollToIndex: mock(), scrollToEnd: mock() };
  const getId = (item) => item;
  const sample = (messages) => (
    <MessageScroller
      messages={messages}
      getId={getId}
      renderMessage={(item) => <text>{item}</text>}
      firstUnreadId="b"
    />
  );
  const { tree, press } = render(sample(["a", "b"]), ({ type }) => (type === "list" ? list : null));
  const props = () => tree.root.findByType("list").props;
  const scroll = (y, height, content) =>
    act(() =>
      props().onScroll({ contentOffset: { y }, layoutMeasurement: { height }, contentSize: { height: content } }),
    );
  expect(props().maintainScrollAtEnd).toBe(true);
  expect(props().keyExtractor).toBe(getId);
  scroll(300, 300, 600);
  scroll(300, 300, 650);
  scroll(350, 300, 650);
  scroll(350, 180, 650);
  expect(list.scrollToEnd).toHaveBeenCalledTimes(2);
  scroll(250, 180, 650);
  scroll(250, 180, 710);
  act(() => tree.update(sample(["older", "a", "b"])));
  expect(list.scrollToEnd).toHaveBeenCalledTimes(2);
  press("Jump to unread");
  expect(list.scrollToIndex).toHaveBeenCalledWith({ index: 2, animated: false });
  press("Jump to latest");
  expect(list.scrollToEnd).toHaveBeenLastCalledWith({ animated: false });
  act(() => tree.unmount());
});

test("requires an answer, restores choices on Back, and drops a skipped answer", () => {
  const submit = mock(),
    focus = mock();
  const questions = [
    { id: "why", label: "Why?", required: true },
    {
      id: "choice",
      label: "Pick",
      multiple: true,
      options: [
        { id: "a", label: "A" },
        { id: "b", label: "B" },
      ],
    },
  ];
  const { tree, press } = render(<Questionnaire questions={questions} onSubmit={submit} />, () => ({ focus }));
  press("Next");
  expect(focus).toHaveBeenCalledTimes(1);
  act(() => tree.root.findByType("input").props.onChangeText("Because"));
  press("Next");
  press("A");
  press("B");
  press("Back");
  expect(tree.root.findByType("input").props.value).toBe("Because");
  press("Next");
  expect(tree.root.findAllByType("button").filter((node) => node.props.selected)).toHaveLength(2);
  press("Skip");
  expect(submit).toHaveBeenCalledWith(new Map([["why", { text: "Because", choices: [] }]]));
  act(() => tree.unmount());
});

test("renders draft controls only when the owner provides them", () => {
  const retry = mock(),
    cancel = mock();
  const file = { id: "f", name: "photo", status: "failed" };
  const { tree, press } = render(<Attachment file={file} onRetry={retry} onCancel={cancel} />);
  press("Retry");
  press("Remove");
  expect(retry).toHaveBeenCalledTimes(1);
  expect(cancel).toHaveBeenCalledTimes(1);
  act(() =>
    tree.update(
      <Message outgoing sender="You">
        <Attachment file={file} />
      </Message>,
    ),
  );
  expect(tree.root.findAllByType("button")).toHaveLength(0);
  act(() => tree.unmount());
});
