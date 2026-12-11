# Styling without React re-renders

Research note, December 2026. Sources are Uniwind's public docs and the release post (links at the end).
Uniwind Pro is commercial and closed source. Nothing here comes from its code; it describes the public
design and works out what Flyck can do on NitroUI 0.4.0. The renderer patch has since moved to NitroUI 0.6.0
unchanged in behaviour; the table below still describes stock 0.4.0, and the notes under "Still on React" hold on 0.6.0.

## How Uniwind Pro does it

- **The engine sits outside React.** Pro runs on the second-generation Unistyles C++ engine, built on
  react-native-nitro-modules. When a component mounts, the engine keeps a reference to the component's
  Fabric `ShadowNode` and stores that component's style metadata.
- **Dependencies are tracked at build time.** A Metro plugin records which runtime inputs each class
  depends on: theme, colour scheme, dimensions (breakpoints), orientation, insets, font scale, RTL,
  adaptive themes and CSS variables. Classes with no runtime dependency (`flex-1 p-4`) are never
  registered.
- **Updates are selective and atomic.** When an input changes, the engine recomputes only the
  affected classes in one round trip to the JS parser. It then commits the results straight into
  the Shadow Tree, or for a few props into the native layer (Kotlin/Objective-C, for example a
  Switch's `tintColor`). The docs say "all views update atomically in the same frame." Hidden
  screens get the update too: frozen, Suspense or Activity content and screens back in the stack.
- **Press and focus are a bitmask.** Component state (pressed, focused, disabled, scoped theme) is
  kept as bits, so looking up a `pressed:` variant costs nothing. `pressed:` and `disabled:` work on
  `Pressable` and the Touchables.
- **Reanimated needs care.** Reanimated also writes to Shadow Tree commits. The author calls timing
  Pro's commits around Reanimated's "the hardest part".
- **A few cases still re-render.** Components with no exposed shadow node (`InputAccessoryView`) or
  with internal React state (`TouchableHighlight`) fall back to a hook that re-renders. The reactive
  `useUniwind()` hook re-renders by design; `Uniwind.setTheme()` does not.

In short, Pro owns a per-view registry of runtime-dependent styles and can write props to native
views without going through React.

## Where `@flyck/style` stands

`Styled` already does most of the bookkeeping Pro describes:

- Classes are compiled at build time. Static classes become plain props and never subscribe to
  anything, the same as Pro's "unregistered" classes.
- A dynamic class carries its dependencies (`deps.conditions`). `Styled` subscribes only to the
  conditions it uses: colour scheme, window size and orientation, reduced motion, safe area, own
  press/focus, and group press/focus.
- Animatable values (opacity, background, borderColor, cornerRadius, transforms) already go to the
  native view through `ViewRef` setters after mount, so transitions and the theme cross-fade
  animate natively.

The gap was that every condition change went through React state, so each subscribed `Styled`
re-rendered even when the only result was one of those natively applied values.

## What NitroUI 0.4.0 allows, and what our patch adds

| Mechanism                                                                                                                                                                     | Stock 0.4.0 | With the flyck renderer patch                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------- |
| Imperative prop setters on a mounted view (`ViewRef.setBackgroundColor`, `opacity`, `setBorderColor`, `cornerRadius`, `setTranslation`/`setScale`/`setRotation`, `animate()`) | Yes         | Unchanged.                                                                                                             |
| Colour pairs resolved natively per scheme                                                                                                                                     | No          | **Yes**: `{ light, dark }` on `style.background`, `style.borderColor` and `Text.color` (see below).                    |
| Text colour set imperatively                                                                                                                                                  | Partly      | `Label.color` plus `afterUpdate()` always worked outside a commit (`setDefaultTextColor` uses it). Styled now uses it. |
| Text size or weight set imperatively                                                                                                                                          | No          | No. The label marks its layout node dirty, but only a React commit runs the layout pass again.                         |
| Layout (`layout` prop) set imperatively                                                                                                                                       | No          | No (see "Still on React").                                                                                             |
| Native press state                                                                                                                                                            | No          | **Yes**: `pressedStyle` prop / `View.setPressedStyle`.                                                                 |
| A Shadow Tree or commit hook                                                                                                                                                  | No          | No. NitroUI has no Fabric shadow tree; the per-view registry lives in the native views (below).                        |

## What is native now

### Colour pairs (`dark:` colours)

The renderer patch adds `View.setDynamicBackgroundColor(light, dark)`, `View.setDynamicBorderColor(light, dark)` and
`Label.darkColor`, and the renderer's prop setters accept a `DynamicColor` (`{ light, dark }`) for `style.background`,
`style.borderColor` and `Text.color`.

- **iOS.** Backgrounds are a `UIColor(dynamicProvider:)`, which UIKit resolves against each view's traits. Borders
  (a `CGColor`) and labels sit in a weak registry (`SchemeColors`) that re-applies them when the window's
  interface style changes, in the same trait pass. That pass is triggered by the system setting and by
  `Appearance.setColorScheme` (`overrideUserInterfaceStyle`), so it covers flyck's `setColorScheme` too.
- **Android.** A scheme change through `AppCompatDelegate` recreates the Activity. Every `ViewState` and
  `HybridLabel` is already an `ActivityAttachment`, and the views' context wrapper moves to the new Activity, so
  `onActivityAttached` re-applies each pair from the new `uiMode` before the new Activity draws. Views on hidden
  screens are registered too.

`@flyck/style` emits a pair when the colour scheme is the only condition a class list depends on and it changes only
colours (background, border, text colour). The compiler precomputes it into the descriptor (`schemes`) for class lists
with no runtime variable; `Styled` works it out at runtime otherwise (theme colours such as `bg-card` from
`--color-theme-*`). It renders the pair and **does not subscribe to the scheme at all**, so a switch costs no JavaScript.

The JavaScript path stays the fallback when the app replaces the scheme source with `setConditionSources({ colorScheme })`
(a source without `native: true`), when a non-colour value depends on the scheme (`dark:p-8`, `dark:opacity-50`,
gradients), and for components that are not renderer hosts (`View`, `Text`, `ScrollView`), whose prop handling we can't
assume takes a pair. flyck's own theme drives `Appearance.setColorScheme`, so it gets the native path. Tint colours are not
covered: the compiler emits none today.

Trade-off: a native switch is instant, where the JavaScript path cross-faded colours over 0.25 s.

### Pressed style (`active:`)

The patch adds `View.setPressedStyle({ opacity, scale, backgroundColor, borderColor, duration })` and a `pressedStyle` prop.
iOS adds a zero-delay `UILongPressGestureRecognizer` that recognises alongside every other recognizer and never cancels
touches; it saves the view's alpha, transform and colours on touch down and restores them on up, cancel or a move past
UIKit's allowable movement. Android observes `NitroViewGroup.dispatchTouchEvent` and restores on up, cancel or a move
past the touch slop (container views only, so `Styled` keeps the JavaScript path for a `Text`).

`Styled` uses it on a `View` when a press changes only opacity, a uniform scale (from rest 1) and solid colours, the same
in both schemes, and the view starts no group. The duration comes from a `transition` naming one of those keys. Styled
then adds no gesture recognizer, and the press needs no JavaScript.

### Text colour

When a `Text`'s colour changes for a reason Styled already handles without React (a JavaScript-path scheme switch or a
press), it sets `label.color` and calls `afterUpdate()`, instead of re-rendering.

### Render counts (`packages/style/src/runtime/Styled.test.tsx`, `rootVariables.test.tsx`)

| Change                                                                       | Before                             | Now                                                     |
| ---------------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------- |
| Light to dark on `p-4 rounded-card bg-card dark:bg-zinc-900 active:scale-95` | 0 renders, JS `setBackgroundColor` | 0 renders, **0 JS calls** (native colour pair)          |
| Press on the same view                                                       | 0 renders, JS `setScale`           | 0 renders, **no JS** (native pressed style)             |
| Light to dark on a theme colour (`bg-solid` from a runtime root variable)    | 0 renders, JS `setBackgroundColor` | 0 renders, 0 JS calls                                   |
| Light to dark on `text-ink dark:text-paper` (`Text`)                         | 1 re-render                        | 0 renders, 0 JS calls (native pair)                     |
| `active:text-paper` on a `Text`                                              | 1 re-render                        | 0 renders (`label.color` + `afterUpdate()`)             |
| Light to dark with an app scheme source (`setConditionSources`)              | 0 renders                          | 0 renders, JS `setBackgroundColor` (fallback unchanged) |
| `dark:p-8` / `active:p-2` (layout)                                           | 1 re-render                        | 1 re-render (still needed)                              |

On device (`packages/examples/chat-bench/__tests__/lab/native-colors.harness.tsx`, passing on the iOS 27.2 simulator and
the Android 17 emulator), `Appearance.setColorScheme("dark")` recolours a pushed screen's background and text and the
screen behind it in the stack, with no React commit on either screen. The pressed style compiles and runs on both
platforms but has no device test yet: the harness cannot drive a touch.

## Still on React

- **Layout** (`dark:p-8`, breakpoints `sm:p-8`, `landscape:flex-row`, `env(safe-area-*)`). The renderer's layout pass
  (`NLSolve`/`NLApplyLayout`) runs only in `resetAfterCommit` or its own `requestLayout` microtask, both inside the
  renderer closure created per root. An imperative `setLayout(view, partial)` needs the renderer to expose that
  request per root and `Styled` to freeze layout props the way it freezes animatable ones. Not done here.
- **Text size and weight**, for the same reason: the label marks its node dirty, but nothing solves the layout again.
  NitroUI 0.6.0 adds a native `invalidateLayout()` that schedules a pass for a view's tree, but only `TextInput` and
  `List` call it; labels and JavaScript cannot.
- **Focus, group state, reduced motion**: subscribe and re-render as before.
- **Gradients and shadows** that depend on the scheme, and scheme-dependent non-colour values.
- **An app scheme source** set with `setConditionSources`: keeps the JavaScript path (it cannot reach native views).
- **Android `configChanges="uiMode"`**: an app that opts out of the recreate gets no `onActivityAttached`, so pairs would
  not switch. None of our apps do; upstream would need an `onConfigurationChanged` hook.

## Sources

- [Shadow Tree Updates — Uniwind docs](https://docs.uniwind.dev/pro/shadow-tree-updates)
- [Shadow Tree Diagnostics — Uniwind docs](https://docs.uniwind.dev/pro/shadow-tree-diagnostics)
- [Uniwind Pro changelog](https://docs.uniwind.dev/pro/changelog)
- [Zero re-renders on theme change: Introducing Uniwind Pro](https://reactnativecrossroads.com/posts/uniwind-pro-1-release/)
