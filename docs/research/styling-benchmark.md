# Styling benchmark: Tailwind vs StyleX in `@flyck/style`

_Measured 2026-12-10 on the host (macOS arm64, Bun 1.4.5 for builds, Node with production React for
rendering). No simulators or emulators. Other agents were running simulator benchmarks at the same
time, and the load average ranged from 15 to 87, so absolute times vary up to 3–4× between runs.
"Before" and "after" runs were alternated to keep the comparison fair. Read the numbers as relative._

**Short version.** Tailwind is the faster front end to **build**: about 0.8 ms of transform per file
against 9–10 ms for StyleX, whose Babel plugin is most of that cost, and a 200-component app builds
about 2.5–3× faster warm. Tailwind pays a fixed setup instead (Tailwind compile plus oxide scan, about
40 ms warm and 110 ms cold). The two produce the **same output** for equivalent styles: the same
120 constants, byte for byte, and class tables of similar size (19.5 KB for StyleX, 22.8 KB for
Tailwind). At **runtime** they render identically once an element reaches `Styled`. The differences
come from what each front end leaves for runtime: `cva` is the slowest composed path (about 90–100 µs
per changed element, because of `cva` itself), and StyleX's `props(a, cond && b)` was a runtime
lookup until this change. It now compiles to constants and skips `Styled` (about 30 µs to 1 µs
per changed element).

## Method

Code lives in `packages/style/bench/` (`run.sh` runs everything; `report.ts` summarises).

- **Fixture** (`fixture.ts`): 200 components in 20 files, written twice with the same declarations,
  once with Tailwind classes and once with `stylex.create`. Per file: 4 static views, 2 static texts,
  1 `dark:` view, 1 `active:` + `md:` view, 1 conditional composed at runtime (`cn(base, active && x)`
  / `stylex.props(s.base, active && s.on)`), and 1 variant (`cva` / `variants[size]`) on even files or
  a dynamic value (`style={{ width }}` / `stylex.props(s.base, s.w(width))`) on odd files.
- **Build** (`build.ts`): rolldown with the front end's plugins, timing every plugin hook. Cold is the
  first build in a fresh process. Warm is a later full build in the same process with new plugin
  instances. Watch is rolldown `watch()` after changing one colour in one file. 5 warm builds and 3
  rebuilds per process, 5 processes per side.
- **Runtime** (`runtime.ts`, `runtime-build.ts`): each built app is bundled with production React,
  `react-test-renderer` (legacy root, `flushSync`) and the renderer stub from `test/stubs`, then run
  with plain Node. A first attempt under Vitest spent about a quarter of its time in the module
  runner's import proxies, and development React made `Styled` look 5× slower than it is. Each case
  mounts 400 copies of one component (12 rounds), then re-renders them 30 times with the same props
  and 30 times with alternating props. The table gives µs per element. JSON.stringify calls are
  counted by wrapping it during the update rounds.
- **Equivalence**: `BENCH_SNAPSHOT=1` records every prop each view receives, for both prop sets in
  light and dark. The before and after snapshots are byte-identical for both front ends (883 views each).

## Build cost

Medians of 5 processes, with min–max across processes. Times include contention from the other agents.

| Measure                              | Tailwind         | StyleX before   | StyleX after   |
| ------------------------------------ | ---------------- | --------------- | -------------- |
| Cold full build (ms)                 | 312 (95–443)     | 1030 (297–1183) | 962 (319–1350) |
| Warm full build (ms)                 | 158–189 (38–248) | 475 (161–562)   | 465 (147–496)  |
| Transform per file (ms)              | 0.78 (0.49–0.84) | 10.0 (6.7–11.9) | 8.8 (5.9–9.4)  |
| of which className transform (ms)    | 0.8              | 0.7             | 1.6            |
| Front-end setup, cold / warm (ms)    | 113 / 40         | 0.1 / 0         | 0.1 / 0        |
| Watch rebuild, one file changed (ms) | 127–178 (40–226) | 391 (133–483)   | 398 (136–568)  |

Tailwind's two columns (before and after) did not differ beyond noise, so its row gives the range of both
medians. Per-file StyleX time is almost all Babel: transforming one fixture file took about 9 ms with the StyleX plugin
and 2 ms without it (parse, TypeScript, generate and source map). Turning off source maps saved about
3 ms, but the bundler needs them, so they stay.

**Stylesheet rebuilds.** StyleX adds its CSS file by file, and every addition made the next
`warningsFor()` or table read rebuild the whole table: parse every rule, then resolve every class
layer again for its warnings. A build of the fixture did 21 full rebuilds, so the cost grows with
files × rules. `bench/sheet.ts` adds rules the way StyleX does (3 alternating runs each):

| Rules added file by file | Before (ms)    | After (ms)    |
| ------------------------ | -------------- | ------------- |
| 20 files × 12 rules      | 55 (28–57)     | 18 (12–19)    |
| 100 files × 20 rules     | 812 (804–3077) | 266 (212–995) |

The rebuild is still linear per addition (it merges every chunk). Making it fully incremental would
mean caching each chunk's layers with their cascade index, which is a larger change.

## Output

Same for both runs unless marked. Bytes are the JSON as emitted.

| Measure                               | Tailwind     | StyleX before | StyleX after          |
| ------------------------------------- | ------------ | ------------- | --------------------- |
| Elements compiled to constants        | 120          | 120           | 120 + 20 choices      |
| Constant bytes                        | 10,812       | 10,812        | 10,812 (+ 20 choices) |
| Elements through `Styled`             | 80           | 80            | 60                    |
| of which with a hoisted descriptor    | 50¹          | 40            | 40                    |
| of which with `__sp` (StyleX spreads) | 0            | 40            | 20                    |
| Descriptor bytes                      | 17,418       | 15,095        | 15,095                |
| Class table: classes / bytes          | 248 / 22,815 | 249 / 19,544  | 249 / 19,544          |
| App bundle, minified (bytes)          | 69,281       | 66,441        | 67,591                |

¹ 40 conditional plus 10 `{ native }` constants for `style={{ width }}`. Tailwind's other 30 `Styled`
elements get a `cn()`/`cva` string, which the runtime looks up in the class table.

By kind of style:

| Kind                                    | Tailwind                        | StyleX before                      | StyleX after                   |
| --------------------------------------- | ------------------------------- | ---------------------------------- | ------------------------------ |
| Static                                  | constant                        | constant                           | constant                       |
| `dark:`, `active:`, breakpoints         | `Styled` + descriptor           | `Styled` + descriptor              | `Styled` + descriptor          |
| Conditional (`cn` / `props(a, c && b)`) | `Styled` + runtime lookup       | `Styled` + `__sp` lookup           | **constant chosen at runtime** |
| Variant (`cva` / `variants[size]`)      | `Styled` + runtime lookup       | `Styled` + `__sp` lookup           | `Styled` + `__sp` lookup       |
| Dynamic value                           | `Styled` + constant, `style={}` | `Styled` + `__sp` with inline vars | same                           |

StyleX compiles `props(a, cond && b)` with static styles into `{0: {className}, 1: {className}}[!!cond << 0]`,
so every class list is known at build time. Tailwind's `cn(...)` is opaque to the transform. The
equivalent that can fold is `className={cond ? "a" : "b"}`, which now compiles the same way.

## Runtime cost

µs per element, production React; median of 5 processes (min–max). The update rows use 400 elements
re-rendered by their parent; "changed" alternates the props each round.

| Case                                   | Tailwind before  | Tailwind after   | StyleX before   | StyleX after      |
| -------------------------------------- | ---------------- | ---------------- | --------------- | ----------------- |
| Static view, update                    | 1.3 (0.6–1.4)    | 1.4 (1.3–1.5)    | 1.3 (1.0–1.6)   | 1.4 (1.3–1.7)     |
| `dark:` mount                          | 87 (51–89)       | 89 (66–113)      | 46 (15–79)      | 41 (25–54)        |
| `dark:` update, same props             | 13.7 (11.7–16.8) | 11.1 (10.8–24.3) | 12.4 (9.1–32.7) | 13.8 (10.6–14.9)  |
| `active:` + `md:` update, same props   | 14.6 (11.0–19.2) | 10.4 (10.1–13.0) | 11.3 (9.5–13.9) | 10.5 (9.3–13.6)   |
| Conditional mount                      | 52 (28–64)       | 38 (24–41)       | 32 (15–58)      | **3.0 (1.5–3.6)** |
| Conditional update, same props         | 11.3 (10.4–12.4) | 8.7 (7.5–11.4)   | 10.4 (8.1–13.0) | **1.2 (1.1–1.4)** |
| Conditional update, changed            | 48 (21–56)       | 31 (19–57)       | 30 (16–48)      | **1.1 (1.1–1.2)** |
| Variant mount                          | 93 (62–102)      | 97 (25–112)      | 20 (17–41)      | 31 (20–43)        |
| Variant update, changed                | 107 (89–151)     | 89 (34–102)      | 38 (17–46)      | 31 (13–41)        |
| Dynamic value update, changed          | 11.3 (9.7–16.1)  | 7.8 (5.6–9.2)    | 31 (21–67)      | 29 (16–37)        |
| Whole app (200 components), mount (ms) | 3.5 (3.2–6.1)    | 3.4 (2.8–4.4)    | 2.7 (2.0–4.2)   | 2.2 (1.7–3.6)     |
| Whole app, toggle all props (ms)       | 2.2 (2.1–2.3)    | 1.7 (1.6–1.9)    | 1.6 (1.4–1.9)   | **1.0 (0.6–1.1)** |

JSON.stringify calls per `Styled` render:

| Path                       | Before                                        | After |
| -------------------------- | --------------------------------------------- | ----- |
| Descriptor or class string | 1 (`structure()`, ~34 chars)                  | 0     |
| StyleX `__sp`              | 2 (`spreadsKey` + `structure()`, 68–98 chars) | 0     |

What the profile and these numbers show:

- **`Styled` costs about 10 µs per update and 20–90 µs per mount, against about 1.3 µs for a
  constant element.** Most of it is React work for its ~20 hooks: five `useSyncExternalStore`
  subscriptions, three layout effects that run on every commit, and the objects built each render.
  It allocates about 5–7 KB per render against 0.2–0.6 KB for a constant (heap growth over the update
  rounds; this moves with GC timing, so it is approximate). The front end does not change this cost.
  Producing fewer `Styled` elements does.
- **The JSON.stringify calls were a small part.** `structure()` (with the `withoutAnimatable` copy it
  serialises) was 7–9% of `Styled`'s time in CPU profiles, and `spreadsKey` under 1%. Removing them cut "same props" updates by about
  10–25% on the descriptor and `cn` paths, within the noise on the others. `describeClassName` was
  already cached by class string and did not show up in the profile.
- **The composed paths differ because of their libraries, not the core.** `cva` takes 90–100 µs per
  changed element, about 3× StyleX's `variants[size]` lookup (31–38 µs). StyleX's dynamic values
  (`props(s.w(width))`) cost about 30 µs per change because each new value is resolved from scratch
  with inline variables. Tailwind's `style={{ width }}` costs 8–11 µs, because its class part is a
  build-time constant.

## Changes

1. `perf(style): reuse parsed rules and resolve warnings across stylesheet rebuilds` (`core/css.ts`).
   Rule bodies and declarations are parsed once and kept while a build still uses them. Each
   declaration list's resolve warnings are cached until the root variables change. The selector
   regexes are compiled once instead of four times per selector. 3× faster rebuilds (table above).
2. `perf(style): drop Styled's per-render JSON.stringify calls` (`runtime/Styled.tsx`). StyleX spreads
   are compared field by field against the previous render's (the same rules as before: falsy spreads
   are equal and `undefined` values are absent), instead of being serialised into a key.
   `structure()` is now serialised only when a scheme change or press calls `update()`, not on every
   render. The native-apply code (`applyValues`, `applyTarget`, the colour scheme and the press path)
   is unchanged, apart from `update()` serialising both sides of its comparison.
3. `perf(style): fold choices between static class lists into hoisted constants` (`core/jsx.ts`).
   StyleX's compiled `{0: {className: "a"}, 1: {className: "a b"}}[index]` and Tailwind's
   `className={cond ? "a" : "b"}` compile each class list at build time. When none of them has
   conditions and the element has no `layout`/`style` props, the element spreads
   `{0: __nitroStyle0, 1: __nitroStyle1}[index]` and never reaches `Styled`. Otherwise it passes the
   hoisted descriptors to `Styled` instead of a class string looked up at runtime.

Not changed: Babel's cost in the StyleX front end. It belongs to `@stylexjs/babel-plugin`, and
skipping source maps, the only option that helped, would break mapping in app builds. `variants[size]`
and dynamic-value `props()` calls stay at runtime, because the transform cannot know their arguments.

## Tests

`packages/style`: 81 tests pass (79 before, plus 2 for the folding). The transform test that
expected `className={on ? "font-semibold" : "p-4"}` to stay at runtime now uses a `cn()` call. A new
test covers the folded form. `tsc --noEmit` reports only the four errors that are there without these
changes: `src/flyck/*` cannot resolve `flyck/plugin` and `flyck/kit` until the `flyck` package is built.
