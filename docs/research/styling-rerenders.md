# Styling without React re-renders

Research note, December 2026. Sources are Uniwind's public docs and the release post (links at the end).
Uniwind Pro is commercial and closed source. Nothing here comes from its code; it describes the public
design and works out what Flyck can do on NitroUI 0.4.0.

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

## What NitroUI 0.4.0 allows

| Mechanism                                                                                                                                                                     | Available? | Notes                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Imperative prop setters on a mounted view (`ViewRef.setBackgroundColor`, `opacity`, `setBorderColor`, `cornerRadius`, `setTranslation`/`setScale`/`setRotation`, `animate()`) | Yes        | Synchronous JSI calls into the native view, with no React commit.                                                                                       |
| Semantic or dynamic colours (UIColor dynamic provider, Android `-night` resources, `PlatformColor`)                                                                           | **No**     | `ColorValue` is a 0xRRGGBBAA number or a CSS string. `processColor` turns it into one RGBA number, and native builds a static `UIColor(rgba:)` from it. |
| Text props (`color`, `fontSize`, …) set imperatively                                                                                                                          | No         | They are host props. A `Text` has no public setter outside a React commit.                                                                              |
| Layout (`layout` prop, the Yoga-like NitroLayout node) set imperatively                                                                                                       | No         | Layout goes through the renderer commit, so a layout change needs a render.                                                                             |
| Native press state (a pressed variant resolved natively)                                                                                                                      | No         | Press comes from a `LongPressGestureRecognizer` with a zero delay, whose callback runs in JS. There is no native "pressed style" slot.                  |
| A Shadow Tree or commit hook                                                                                                                                                  | No         | NitroUI has no Fabric shadow tree. Its renderer commits straight to Nitro views.                                                                        |

## What Flyck does now (implemented)

`Styled` reads the colour scheme and its own press state live, without React state. When either
changes, `Styled` resolves the style again outside React:

- If only animatable values change, `Styled` applies them through the view's setters. Colours
  cross-fade on a scheme change and `transition` keys animate. Nothing re-renders.
- If anything else changes (layout, text props, non-animatable style, transition, or variables the
  view provides to its children), `Styled` re-renders as before, so the result is always correct.

Covered without a re-render:

- `dark:bg-*`, `dark:border-*` and `dark:opacity-*` on any view
- `active:opacity-*`, `active:scale-*`, `active:bg-*` and other press-only animatable changes
- A press on a view that provides CSS variables: its children never re-render. A view that is a
  `group` still re-renders, because its children read group state through context.

Render counts in `packages/style/src/runtime/Styled.test.tsx`:

| Change on `p-4 rounded-card bg-card dark:bg-zinc-900 active:scale-95` | Before      | After                                                   |
| --------------------------------------------------------------------- | ----------- | ------------------------------------------------------- |
| Light to dark                                                         | 1 re-render | 0 (native `setBackgroundColor` in an `animate()` block) |
| Press began                                                           | 1 re-render | 0 (native `setScale`)                                   |
| Press on a `theme-a active:scale-95` variable provider                | 1 re-render | 0                                                       |
| `dark:p-8` / `active:p-2` (layout)                                    | 1 re-render | 1 re-render (still needed)                              |

## What needs NitroUI changes

1. **Dynamic colours** (`{ light, dark }` resolved by `UIColor(dynamicProvider:)` / Android
   configuration). With these, a scheme flip would cost no JS at all and would reach hidden screens.
   This is the closest match to Pro, and it would remove the per-view subscription.
2. **Imperative text setters** (`color`, `fontWeight`), so `dark:text-*` stops re-rendering.
3. **Imperative layout patches** (`ViewRef.setLayout(partial)` that marks the layout node dirty), so
   breakpoint and orientation changes (`sm:p-8`, `landscape:flex-row`) and `env(safe-area-*)`
   padding skip React.
4. **A native pressed-style slot** (props applied by native on touch down and up), so `active:`
   costs no JS round trip and works while JS is busy.
5. **A registry pass** (optional): an engine-level list of views by dependency, so a theme flip
   updates views that are mounted but frozen. Today a frozen `Styled` catches up on its next commit.

Until those exist, window size, orientation, safe area, reduced motion, focus and group state keep
the subscribe-and-re-render path. They are rarer than theme flips and presses, and most of what
they change is layout.

## Sources

- [Shadow Tree Updates — Uniwind docs](https://docs.uniwind.dev/pro/shadow-tree-updates)
- [Shadow Tree Diagnostics — Uniwind docs](https://docs.uniwind.dev/pro/shadow-tree-diagnostics)
- [Uniwind Pro changelog](https://docs.uniwind.dev/pro/changelog)
- [Zero re-renders on theme change: Introducing Uniwind Pro](https://reactnativecrossroads.com/posts/uniwind-pro-1-release/)
