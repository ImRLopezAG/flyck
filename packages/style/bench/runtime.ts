// Mount and update cost per element of the fixture bundles' components, through the test renderer.
import { appendFileSync } from "node:fs";
import { PerformanceObserver } from "node:perf_hooks";
import { createElement, type ComponentType } from "react";
import { act as testAct, create as testCreate, type ReactTestRenderer } from "react-test-renderer";
import { colorScheme, renders, View } from "../test/stubs/nitro-ui-renderer";

// Production React (NODE_ENV=production), which apps ship, has no act(). A legacy root, which the
// renderer allows in its React Native mode, renders and commits synchronously instead.
const production = typeof testAct !== "function";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = !production;
if (production) (globalThis as { IS_REACT_NATIVE_TEST_ENVIRONMENT?: boolean }).IS_REACT_NATIVE_TEST_ENVIRONMENT = true;
// flushSync renders and commits every root's synchronous work before it returns.
// The renderer's types predate these options.
type LegacyOptions = { unstable_isConcurrent: false };
const LEGACY = { unstable_isConcurrent: false } as LegacyOptions as unknown as Parameters<typeof testCreate>[1];
const flusher = production
  ? (testCreate(null as never, LEGACY) as ReactTestRenderer & { unstable_flushSync: (run: () => void) => void })
  : undefined;
const act = (run: () => void) => (flusher ? flusher.unstable_flushSync(run) : testAct(run));
const create = (element: Parameters<typeof testCreate>[0]) => {
  let renderer!: ReactTestRenderer;
  act(() => void (renderer = testCreate(element, production ? LEGACY : undefined)));
  // Guards against timing a render that was only scheduled.
  const children = (renderer.toJSON() as { children?: unknown[] } | null)?.children;
  if (!children?.length) throw new Error("the render did not commit synchronously");
  return renderer;
};

/** What every view receives for each prop combination and colour scheme, to compare two builds' output. */
export function snapshot(bundle: Bundle): string {
  const lines: string[] = [];
  const replacer = (_key: string, value: unknown) =>
    typeof value === "function"
      ? "fn"
      : typeof value === "object" && value?.constructor?.name === "LongPressGestureRecognizer"
        ? "press"
        : value;
  for (const scheme of ["light", "dark"] as const) {
    act(() => colorScheme.set(scheme));
    for (const props of [
      { active: false, size: "sm", width: 100 },
      { active: true, size: "lg", width: 120 },
    ] as Props[]) {
      renders.length = 0;
      const renderer = create(createElement(bundle.App!, props));
      for (const { name, props: received } of renders) {
        lines.push(`${scheme} ${JSON.stringify(props)} ${name} ${JSON.stringify(received, replacer)}`);
      }
      act(() => renderer.unmount());
    }
  }
  act(() => colorScheme.set("light"));
  return lines.join("\n");
}

type Props = { active?: boolean; size?: "sm" | "lg"; width?: number };
type Bundle = Record<string, ComponentType<Props>>;

const ELEMENTS = 400;
const MOUNTS = Number(process.env.BENCH_MOUNTS ?? 12);
const UPDATES = Number(process.env.BENCH_UPDATES ?? 30);

/** Index of a component of each kind; see bench/fixture.ts. */
const CASES: { name: string; component: number; a: Props; b: Props }[] = [
  { name: "static view", component: 0, a: {}, b: {} },
  { name: "static text", component: 4, a: {}, b: {} },
  { name: "dark: (literal)", component: 6, a: {}, b: {} },
  { name: "active: + md: (literal)", component: 7, a: {}, b: {} },
  { name: "conditional (cn / props(a, c && b))", component: 8, a: { active: false }, b: { active: true } },
  { name: "variant (cva / variants[size])", component: 9, a: { size: "sm" }, b: { size: "lg" } },
  { name: "dynamic value (style={} / props(fn(w)))", component: 19, a: { width: 100 }, b: { width: 120 } },
];

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};
const summary = (values: number[], digits = 2) => ({
  median: +median(values).toFixed(digits),
  min: +Math.min(...values).toFixed(digits),
  max: +Math.max(...values).toFixed(digits),
});

/** Counts JSON.stringify calls and the characters they return while `run` runs. */
function countStringify<T>(run: () => T): { result: T; calls: number; chars: number } {
  const original = JSON.stringify;
  let calls = 0;
  let chars = 0;
  JSON.stringify = function (...args: Parameters<typeof original>) {
    calls++;
    const out = original.apply(JSON, args);
    chars += out?.length ?? 0;
    return out;
  } as typeof original;
  try {
    return { result: run(), calls, chars };
  } finally {
    JSON.stringify = original;
  }
}

let gcEvents = 0;
const observer = new PerformanceObserver((list) => (gcEvents += list.getEntries().length));
observer.observe({ entryTypes: ["gc"] });
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const gc = () => (globalThis as { gc?: () => void }).gc?.();

const tree = (Component: ComponentType<Props>, props: Props, count: number) =>
  createElement(
    View,
    null,
    Array.from({ length: count }, (_, key) => createElement(Component, { key, ...props })),
  );

export async function runRuntime(front: string, bundle: Bundle) {
  const label = process.env.BENCH_LABEL ?? "run";
  const results: Record<string, unknown> = {};
  for (const { name, component, a, b } of CASES) {
    const Component = bundle[`C${component}`]!;
    // Warm up once so the first mount does not pay for JIT and module setup.
    let renderer: ReactTestRenderer | undefined;
    renderer = create(tree(Component, a, ELEMENTS));
    act(() => renderer!.unmount());

    const mount: number[] = [];
    for (let round = 0; round < MOUNTS; round++) {
      renders.length = 0;
      const start = performance.now();
      renderer = create(tree(Component, a, ELEMENTS));
      mount.push(((performance.now() - start) * 1000) / ELEMENTS);
      if (round < MOUNTS - 1) act(() => renderer!.unmount());
    }

    const measure = async (props: (round: number) => Props) => {
      const times: number[] = [];
      gc();
      await settle();
      const gcBefore = gcEvents;
      const heapBefore = process.memoryUsage().heapUsed;
      const { calls, chars } = countStringify(() => {
        for (let round = 0; round < UPDATES; round++) {
          // The stub records every render; keep that list from growing across rounds.
          renders.length = 0;
          const start = performance.now();
          act(() => renderer!.update(tree(Component, props(round), ELEMENTS)));
          times.push(((performance.now() - start) * 1000) / ELEMENTS);
        }
      });
      const heapAfter = process.memoryUsage().heapUsed;
      await settle();
      const per = UPDATES * ELEMENTS;
      return {
        usPerElement: summary(times),
        stringifyPerElement: +(calls / per).toFixed(2),
        stringifyCharsPerElement: +(chars / per).toFixed(1),
        gcEventsPer1000: +(((gcEvents - gcBefore) * 1000) / per).toFixed(2),
        heapDeltaKB: Math.round((heapAfter - heapBefore) / 1024),
      };
    };
    const same = await measure(() => a);
    const changed = await measure((round) => (round % 2 === 0 ? b : a));
    act(() => renderer!.unmount());
    results[name] = { mountUsPerElement: summary(mount), same, changed };
  }

  // The whole app: 200 components, 80 of them through Styled.
  const App = bundle.App!;
  let renderer: ReactTestRenderer | undefined;
  const appMount: number[] = [];
  for (let round = 0; round < MOUNTS + 1; round++) {
    renders.length = 0;
    const start = performance.now();
    renderer = create(createElement(App, { active: false, size: "sm", width: 100 }));
    if (round > 0) appMount.push(performance.now() - start);
    act(() => renderer!.unmount());
  }
  renderer = create(createElement(App, { active: false, size: "sm", width: 100 }));
  const appUpdate: number[] = [];
  for (let round = 0; round < UPDATES; round++) {
    const props: Props =
      round % 2 ? { active: false, size: "sm", width: 100 } : { active: true, size: "lg", width: 120 };
    renders.length = 0;
    const start = performance.now();
    act(() => renderer!.update(createElement(App, props)));
    appUpdate.push(performance.now() - start);
  }
  act(() => renderer!.unmount());
  results.app = { mountMs: summary(appMount), toggleUpdateMs: summary(appUpdate) };

  const line = JSON.stringify({ front, label, react: production ? "production" : "development", results });
  // Next to the bundle, which runs from bench/out.
  appendFileSync(new URL("./runtime.jsonl", import.meta.url).pathname, line + "\n");
  console.log(line);
}
