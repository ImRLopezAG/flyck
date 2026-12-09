import { act, create } from "react-test-renderer";
import { describe, expect, it } from "vitest";
import { batch, createStore, derived, effect, shallow, useStore } from "./index";

describe("flyck/store", () => {
  it("derives lazily and follows its sources", () => {
    const count = createStore(1);
    const double = derived(() => count.state * 2);
    expect(double.state).toBe(2);
    count.setState(() => 5);
    expect(double.state).toBe(10);
  });

  it("runs an effect on start and once per batch", () => {
    const a = createStore(1);
    const b = createStore(1);
    const seen: number[] = [];
    const stop = effect(() => void seen.push(a.state + b.state));
    batch(() => {
      a.setState(() => 2);
      b.setState(() => 3);
    });
    expect(seen).toEqual([2, 5]);
    stop();
    a.setState(() => 10);
    expect(seen).toEqual([2, 5]);
  });

  it("re-renders a component only when its selected slice changes", () => {
    const store = createStore({ a: 1, b: 1, list: [1] });
    let renders = 0;
    function A() {
      renders++;
      return <>{useStore(store, (s) => s.a)}</>;
    }
    let shallowRenders = 0;
    function L() {
      shallowRenders++;
      return <>{useStore(store, (s) => s.list.map((n) => n * 2), shallow).join(",")}</>;
    }
    let root!: ReturnType<typeof create>;
    act(() => {
      root = create(
        <>
          <A />
          <L />
        </>,
      );
    });
    expect(root.toJSON()).toEqual(["1", "2"]);
    act(() => store.setState((s) => ({ ...s, b: 2 })));
    expect(renders).toBe(1);
    expect(shallowRenders).toBe(1);
    act(() => store.setState((s) => ({ ...s, a: 3, list: [2] })));
    expect(root.toJSON()).toEqual(["3", "4"]);
    expect(renders).toBe(2);
    expect(shallowRenders).toBe(2);
  });
});
