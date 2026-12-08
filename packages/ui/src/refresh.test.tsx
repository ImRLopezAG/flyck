import "../test/register";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { renderedNativeViews } from "../test/stubs/nitro-ui-renderer";
import { ScrollView } from "./index";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let renderer: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = undefined;
  vi.useRealTimers();
});

const refresh = () => renderedNativeViews.findLast((view) => view.name === "FlyckRefresh")!.props;

describe("ScrollView pull-to-refresh", () => {
  it("hides the pulled indicator after the minimum time when the app never sets `refreshing`", () => {
    vi.useFakeTimers();
    act(() => {
      renderer = create(<ScrollView refreshing={false} onRefresh={() => {}} />);
    });
    act(() => (refresh().onRefresh as () => void)());
    expect(refresh().refreshing).toBe(true);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(refresh().refreshing).toBe(false);
  });

  it("gives the refresh wrapper the scroll view's layout, and the scroll view fills it", () => {
    renderedNativeViews.length = 0;
    act(() => {
      renderer = create(<ScrollView layout={{ height: 200, margin: 8 }} onRefresh={() => {}} />);
    });
    expect(refresh().layout).toEqual({ flexDirection: "column", height: 200, margin: 8 });
    const tree = JSON.stringify(renderer!.toJSON());
    expect(tree).toContain('"layout":{"flex":1}');
  });
});
