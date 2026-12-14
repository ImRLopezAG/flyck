import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vite-plus/test";
import { Markdown } from "../src";

vi.mock("../src/Markdown.nitro", () => ({ MarkdownText: class {} }));
vi.mock("nitro-ui-renderer", () => ({ View: "Column", viewPropsSetters: {}, registerView: () => "NativeText" }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("coalesces bursts, flushes final text, cancels replacement and unmount", () => {
  vi.useFakeTimers();
  let root!: ReactTestRenderer;
  const render = (text: string, streaming = true) =>
    act(() => {
      root.update(<Markdown streaming={streaming}>{text}</Markdown>);
    });
  const read = () => root.root.find((node) => node.props.runs !== undefined).props.runs[0].text;
  try {
    act(() => {
      root = create(<Markdown streaming>a</Markdown>);
    });
    render("ab");
    render("abc");
    expect(read()).toBe("a");
    act(() => {
      vi.advanceTimersByTime(16);
    });
    expect(read()).toBe("abc");
    render("abcd");
    render("abcde", false);
    expect(read()).toBe("abcde");
    render("abcdef");
    render("other");
    act(() => {
      vi.advanceTimersByTime(32);
    });
    expect(read()).toBe("other");
    render("other message");
    act(() => {
      root.unmount();
    });
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
