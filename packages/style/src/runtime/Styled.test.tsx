import {
  colorScheme,
  GestureRecognizerState,
  LongPressGestureRecognizer,
  renders,
  rootSize,
  safeArea,
  Text,
  View,
  viewsById,
} from "../../test/stubs/nitro-ui-renderer";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeAll, describe, expect, test } from "vite-plus/test";
import { CARD_CSS } from "../../test/fixtures/card";
import { compileClassName } from "../core/compile";
import { StyleSheet } from "../core/css";
import { createConditionSource, platformColorScheme, reducedMotion, setConditionSources } from "./sources";
import { Styled } from "./Styled";
import { GroupStore } from "./groups";
import { describeClassName, registerStyleTable, styleTable } from "./table";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SAFE_CSS = `@layer utilities {
  .pt-safe { padding-top: env(safe-area-inset-top); }
  .group-active\\:opacity-50:is(:where(.group):active *) { opacity: .5; }
  .active\\:opacity-50:active { opacity: .5; }
  .transition-opacity { transition-property: opacity; transition-duration: .15s; }
  .theme-a { --accent: #ff0000; }
  .bg-accent { background-color: var(--accent); }
  .p-2 { padding: 8px; }
  .active\\:p-2:active { padding: 8px; }
  @media (prefers-color-scheme: dark) { .dark\\:p-8 { padding: 32px; } }
  .text-ink { color: #111111; }
  .active\\:text-paper:active { color: #eeeeee; }
  @media (prefers-color-scheme: dark) { .dark\\:text-paper { color: #eeeeee; } }
}`;

const styles = new StyleSheet({ platform: "ios" });
styles.set("card.css", CARD_CSS);
styles.set("safe.css", SAFE_CSS);

beforeAll(() => registerStyleTable(styles.table));

let renderer: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = undefined;
  renders.length = 0;
  viewsById.clear();
  act(() => {
    colorScheme.set("light");
    rootSize.set({ width: 390, height: 844 });
    reducedMotion.set(false);
    setConditionSources({ colorScheme: platformColorScheme });
  });
});

/** A component that is not one of the renderer's hosts, so Styled keeps every change in JavaScript. */
const Card = (props: Record<string, unknown>) => <View {...props} />;

const descriptor = (className: string) => {
  const compiled = compileClassName(styles, className);
  return compiled.kind === "dynamic" ? compiled.descriptor : { native: compiled.native };
};
const rendersOf = (id: string) => renders.filter((render) => render.props.testID === id);
const last = (id: string) => rendersOf(id).at(-1)!.props;
const pressOf = (id: string) =>
  (last(id).gestureRecognizers as LongPressGestureRecognizer[]).find((g) => g instanceof LongPressGestureRecognizer)!;

const CARD = "p-4 rounded-card bg-card dark:bg-zinc-900 active:scale-95 transition-transform";

describe("Styled", () => {
  test("a scheme switch and a press need no JavaScript: colour pairs and a pressed style go to native", () => {
    act(() => {
      renderer = create(<Styled __c={View} __s={descriptor(CARD)} testID="card" />);
    });
    // Native resolves the pair on every scheme change, hidden screens included, and applies the
    // pressed style on touch down and up. Styled neither subscribes to the scheme nor adds a recognizer.
    expect(last("card").style).toEqual({ cornerRadius: 14, background: { light: 0xfafafaff, dark: 0x18181bff } });
    expect(last("card").pressedStyle).toEqual({ scale: 0.95, duration: 0.15 });
    expect(last("card").gestureRecognizers).toBeUndefined();
    const cardView = viewsById.get("card")!;
    act(() => colorScheme.set("dark"));
    act(() => colorScheme.set("light"));
    expect(rendersOf("card")).toHaveLength(1);
    expect(cardView.calls).toEqual([]);
  });

  test("a colour-scheme-only class compiles to a colour pair", () => {
    const compiled = compileClassName(styles, "bg-card dark:bg-zinc-900");
    expect(compiled.kind).toBe("dynamic");
    if (compiled.kind !== "dynamic") return;
    expect(compiled.descriptor.schemes).toEqual({ style: { background: { light: 0xfafafaff, dark: 0x18181bff } } });
  });

  test("a scheme the app sets in JavaScript keeps the JavaScript path, still without a re-render", () => {
    const scheme = createConditionSource<"light" | "dark">("light");
    act(() => setConditionSources({ colorScheme: scheme }));
    act(() => {
      renderer = create(<Styled __c={View} __s={descriptor(CARD)} testID="card" />);
    });
    expect(last("card").style).toEqual({ cornerRadius: 14, background: 0xfafafaff });
    const cardView = viewsById.get("card")!;
    act(() => scheme.set("dark"));
    expect(rendersOf("card")).toHaveLength(1);
    expect(cardView.calls).toEqual([
      { method: "animate", args: [0.15, 3], animated: false },
      { method: "setBackgroundColor", args: [0x18181bff], animated: true },
    ]);
  });

  test("on a component that is not a renderer host, a dark-mode switch and a press go through view setters", () => {
    const card = descriptor(CARD);
    const plain = compileClassName(styles, "p-4 rounded-card bg-card");
    expect(plain.kind).toBe("static");
    act(() => {
      renderer = create(
        <>
          <Styled __c={Card} __s={card} testID="card" />
          <View testID="sibling" {...(plain.kind === "static" ? (plain.native as object) : {})} />
        </>,
      );
    });
    expect(last("card").layout).toEqual({ padding: 16 });
    expect(last("card").style).toEqual({ cornerRadius: 14, background: 0xfafafaff });
    const cardView = viewsById.get("card")!;
    act(() => colorScheme.set("dark"));
    expect(rendersOf("card")).toHaveLength(1);
    expect(rendersOf("sibling")).toHaveLength(1);
    // The background cross-fades natively; the props keep their first value so they never cut it short.
    expect(cardView.calls).toEqual([
      { method: "animate", args: [0.15, 3], animated: false },
      { method: "setBackgroundColor", args: [0x18181bff], animated: true },
    ]);
    expect(last("card").style).toEqual({ cornerRadius: 14, background: 0xfafafaff });

    cardView.calls = [];
    act(() => pressOf("card").fire(GestureRecognizerState.Began));
    expect(rendersOf("card")).toHaveLength(1);
    expect(rendersOf("sibling")).toHaveLength(1);
    expect(cardView.calls).toEqual([
      { method: "animate", args: [0.15, 3], animated: false },
      { method: "setScale", args: [0.95, 0.95, 0.95], animated: true },
    ]);
    act(() => pressOf("card").fire(GestureRecognizerState.Ended));
    expect(cardView.calls.at(-1)).toEqual({ method: "setScale", args: [1, 1, 1], animated: true });
  });

  test("a text colour change goes to the native label without a re-render", () => {
    act(() => {
      renderer = create(<Styled __c={Text} __t __s={descriptor("text-ink active:text-paper")} testID="label" />);
    });
    expect(last("label").color).toBe(0x111111ff);
    const label = viewsById.get("label")!;
    act(() => pressOf("label").fire(GestureRecognizerState.Began));
    expect(rendersOf("label")).toHaveLength(1);
    expect(label.calls).toEqual([
      { method: "color", args: [0xeeeeeeff], animated: false },
      { method: "afterUpdate", args: [], animated: false },
    ]);
    expect(last("label").color).toBe(0x111111ff);
  });

  test("dark text colour goes to native as a pair on a Text", () => {
    act(() => {
      renderer = create(<Styled __c={Text} __t __s={descriptor("text-ink dark:text-paper")} testID="label" />);
    });
    expect(last("label").color).toEqual({ light: 0x111111ff, dark: 0xeeeeeeff });
    act(() => colorScheme.set("dark"));
    expect(rendersOf("label")).toHaveLength(1);
  });

  test("an explicit style prop wins over class colours across a theme switch", () => {
    act(() => {
      renderer = create(<Styled __c={View} __s={descriptor(CARD)} style={{ background: 0xff0000ff }} testID="own" />);
    });
    expect(last("own").style).toEqual({ cornerRadius: 14, background: 0xff0000ff });
    const view = viewsById.get("own")!;
    view.calls = [];
    act(() => colorScheme.set("dark"));
    expect(view.calls.filter((call) => call.method === "setBackgroundColor")).toEqual([]);
    expect(last("own").style).toEqual({ cornerRadius: 14, background: 0xff0000ff });
  });

  test("breakpoint and orientation styles follow the root's size, as in iPad split view", () => {
    act(() => {
      renderer = create(<Styled __c={View} __s={descriptor("p-4 sm:p-8 landscape:flex-row")} testID="box" />);
    });
    expect(last("box").layout).toEqual({ padding: 16 });
    // It reads no colour scheme, so a theme switch does not re-render it.
    act(() => colorScheme.set("dark"));
    expect(rendersOf("box")).toHaveLength(1);
    act(() => rootSize.set({ width: 694, height: 1024 }));
    expect(last("box").layout).toEqual({ padding: 32 });
    act(() => rootSize.set({ width: 1366, height: 1024 }));
    expect(last("box").layout).toEqual({ padding: 32, flexDirection: "row" });
    act(() => rootSize.set({ width: 320, height: 1024 }));
    expect(last("box").layout).toEqual({ padding: 16 });
  });

  test("motion-reduce turns a transition off while reduced motion is on", () => {
    act(() => {
      renderer = create(
        <Styled
          __c={View}
          __s={descriptor("bg-card active:scale-95 transition-transform motion-reduce:transition-none")}
          testID="t"
        />,
      );
    });
    expect(last("t").pressedStyle).toEqual({ scale: 0.95, duration: 0.15 });
    act(() => reducedMotion.set(true));
    // The native pressed style follows: it applies at once.
    expect(last("t").pressedStyle).toEqual({ scale: 0.95 });
  });

  test("safe-area padding follows the insets", () => {
    act(() => {
      renderer = create(<Styled __c={View} __s={descriptor("pt-safe")} testID="s" />);
    });
    expect(last("s").layout).toEqual({ paddingTop: 47 });
    act(() => safeArea.set({ top: 20, right: 0, bottom: 0, left: 0 }));
    expect(last("s").layout).toEqual({ paddingTop: 20 });
  });

  test("a runtime class string resolves through the table, and explicit props win", () => {
    act(() => {
      renderer = create(<Styled __c={View} __s="p-4 bg-card" layout={{ padding: 2, margin: 1 }} testID="r" />);
    });
    expect(last("r").layout).toEqual({ padding: 2, margin: 1 });
    expect(last("r").style).toEqual({ background: 0xfafafaff });
  });

  test("pressing a group restyles only the descendants that read the group", () => {
    act(() => {
      renderer = create(
        <Styled __c={View} __s={descriptor("group")} testID="g">
          <Styled __c={View} __s={descriptor("group-active:opacity-50")} testID="reader" />
          <Styled __c={View} __s={descriptor("dark:bg-zinc-900")} testID="other" />
        </Styled>,
      );
    });
    act(() => pressOf("g").fire(GestureRecognizerState.Began));
    expect(last("reader").style).toEqual({ opacity: 0.5 });
    expect(rendersOf("other")).toHaveLength(1);
  });

  test("a press animates a transition key the view had no value for at mount", () => {
    act(() => {
      renderer = create(
        <Styled __c={Card} __s={descriptor("p-4 active:opacity-50 transition-opacity")} testID="fade" />,
      );
    });
    const view = viewsById.get("fade")!;
    view.calls = [];
    act(() => pressOf("fade").fire(GestureRecognizerState.Began));
    // The props keep no opacity, so the native animation is not cut short by a prop update.
    expect(last("fade").style).toEqual({});
    expect(view.calls).toEqual([
      { method: "animate", args: [0.15, 3], animated: false },
      { method: "opacity", args: [0.5], animated: true },
    ]);
  });

  test("a re-render with equal StyleX spreads keeps the same ref and describes nothing again", () => {
    const refs: unknown[] = [];
    const Probe = (props: Record<string, unknown>) => {
      refs.push(props.ref);
      return null;
    };
    const ref = () => {};
    const draw = () => <Styled __c={Probe} __s="p-4" __sp={[{ className: "bg-card" }]} ref={ref} />;
    act(() => {
      renderer = create(draw());
    });
    act(() => renderer!.update(draw()));
    expect(refs).toHaveLength(2);
    expect(refs[1]).toBe(refs[0]);
  });

  test("pressing a view that provides variables does not re-render the descendants reading them", () => {
    act(() => {
      renderer = create(
        <Styled __c={Card} __s={descriptor("theme-a active:scale-95")} testID="provider">
          <Styled __c={View} __s={descriptor("bg-accent")} testID="reader" />
        </Styled>,
      );
    });
    expect(last("reader").style).toEqual({ background: 0xff0000ff });
    act(() => pressOf("provider").fire(GestureRecognizerState.Began));
    // Only a transform changes: applied natively, nothing re-renders.
    expect(rendersOf("provider")).toHaveLength(1);
    expect(rendersOf("reader")).toHaveLength(1);
    expect(viewsById.get("provider")!.calls.at(-1)).toEqual({
      method: "setScale",
      args: [0.95, 0.95, 0.95],
      animated: false,
    });
  });

  test("a scheme or press change that touches layout or text still re-renders", () => {
    act(() => {
      renderer = create(<Styled __c={View} __s={descriptor("p-4 dark:p-8 active:p-2")} testID="pad" />);
    });
    expect(last("pad").layout).toEqual({ padding: 16 });
    act(() => colorScheme.set("dark"));
    expect(rendersOf("pad")).toHaveLength(2);
    expect(last("pad").layout).toEqual({ padding: 32 });
    act(() => pressOf("pad").fire(GestureRecognizerState.Began));
    expect(rendersOf("pad")).toHaveLength(3);
    expect(last("pad").layout).toEqual({ padding: 8 });
    act(() => pressOf("pad").fire(GestureRecognizerState.Ended));
    expect(last("pad").layout).toEqual({ padding: 32 });
  });
});

describe("runtime class tables and groups", () => {
  test("runtime registration preserves a __proto__ class", () => {
    const layer = { when: [], decls: [["opacity", ".5"]], order: 1 } as const;
    registerStyleTable({
      classes: JSON.parse(JSON.stringify({ ["__proto__"]: [layer] })),
      root: [],
      initial: {},
      noInherit: [],
    });
    expect(Object.hasOwn(styleTable().classes, "__proto__")).toBe(true);
    expect(describeClassName("__proto__").layers).toEqual([layer]);
  });
  test("replacing group names drops the old group's state", () => {
    const store = new GroupStore(undefined);
    store.set(["a"], { active: true, focus: false });
    store.set(["b"], { active: false, focus: false });
    expect(store.get()).toEqual({ b: { active: false, focus: false } });
  });
  test("a removed own group reveals the enclosing group", () => {
    const parent = new GroupStore(undefined);
    parent.set(["a"], { active: true, focus: false });
    const child = new GroupStore(parent);
    child.set(["a"], { active: false, focus: true });
    child.set(["b"], { active: false, focus: false });
    expect(child.get().a).toEqual({ active: true, focus: false });
  });
});
