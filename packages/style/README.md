# @nitro-router/style

Tailwind v4 and StyleX for [Nitro UI](https://github.com/margelo/nitro-ui), compiled at build time to
Nitro UI's `layout`, `style` and `Text` props. Free and open source, and usable with or without
nitro-router, which re-exports it as `nitro-router/style`, `nitro-router/plugin/tailwind` and
`nitro-router/plugin/stylex`.

## Setup

List a front end in `app.json`'s bundler plugins:

```json
["nitro-router/plugin/tailwind", { "css": "src/global.css" }]
```

```json
"nitro-router/plugin/stylex"
```

Without nitro-router, use `@nitro-router/style/plugin/tailwind` and `@nitro-router/style/plugin/stylex`.

`className` type-checks on every component once the program loads `nitro-router/style` (or
`@nitro-router/style`). A file that imports from it is enough; a Tailwind-only app adds it to
`tsconfig.json`'s `compilerOptions.types`:

```json
"types": ["nitro-router/style"]
```

## How it works

Tailwind's engine (`@tailwindcss/node` with the `@tailwindcss/oxide` scanner) and StyleX's Babel compiler
each produce CSS. lightningcss normalises it, lowering modern colours to sRGB, and one core maps each
declaration onto Nitro UI props.

- A `className` literal whose styles cannot change becomes a hoisted constant, such as
  `{ layout: { padding: 16 }, style: { cornerRadius: 14, background: 0xfafafaff } }`.
- A class list with conditions, or one built at runtime (`cn()`, cva, tailwind-variants), renders through a
  small `Styled` wrapper. It subscribes only to the conditions it uses: colour scheme, window size and
  orientation (per root, so iPad split view works), reduced motion, press (`active:`), focus, `group-*`
  and the safe area.
- `transition-*` properties run as native `view.animate()` animations. A colour-scheme switch cross-fades
  colours on views that read the scheme, unless reduced motion is on.
- `ios:` and `android:` resolve at build time, so the other platform's styles never reach the bundle.

`setConditionSources({ colorScheme })` replaces the system colour scheme, for example with an app theme's,
and `reducedMotion.set(true)` reports the system's reduced-motion setting.

## Tailwind

`@theme`, `@utility`, `@variant` and plugins work as on the web. Added on top:

- `ios:` and `android:` variants. `landscape:` and `portrait:` are Tailwind's own.
- Safe-area utilities: `p-safe`, `px-safe`, `pt-safe` … `m*-safe`, `top-safe` … and their `-or-<n>`
  (at least the spacing) and `-offset-<n>` (plus the spacing) forms, such as `pb-safe-or-4`.
- `cn()`, built on clsx and tailwind-merge.

`className` works on every component. Text props (`text-lg`, `font-semibold`, `text-white`) apply to
components whose name contains `Text`; pass `textComponents` to name others. Nitro UI has no style
inheritance, so text classes on a `View` do nothing.

## StyleX

```tsx
import { stylex } from "nitro-router/style";

const s = stylex.create({
  card: {
    padding: 16,
    backgroundColor: { default: "#fff", "@media (prefers-color-scheme: dark)": "#18181b" },
    transform: { default: null, ":active": "scale(0.95)" },
  },
});

<View {...stylex.props(s.card)} />;
```

StyleX's compiler is consumed without a CSS file. Its Babel result carries `metadata.stylex`: one entry
per atomic class, `[hash, { ltr, rtl }, priority]`, where `ltr` is a single CSS rule such as
`.x1jplu5e:active{transform:scale(.95)}`. Each rule goes into the shared core with its priority as its
cascade position. Static `stylex.props()` calls compile to a `className` string (or, for conditional
arguments, an object of class strings indexed at runtime), which the core turns into constants or a
`Styled` view. Dynamic styles keep a runtime `props()` call whose `style` holds custom properties such as
`--x-width`; `Styled` reads them as inline variables.

`stylex.defineVars` tokens become root variables, including per-scheme values, and `stylex.createTheme`
overrides them for the themed view's descendants.

## Not supported

These produce a build warning naming the file and the declaration or StyleX rule:

- Pseudo-elements: `::before`, `::after`, `::placeholder`, `::selection`, `::marker`, `::backdrop`,
  `::first-line`, `::first-letter`, `::file-selector-button`.
- Pseudo-classes other than `:active` and `:focus` (`:focus-visible` and `:focus-within` act as `:focus`),
  such as `:hover`, `:disabled`, `:checked`, `:first-child`, `:nth-child()`.
- Media queries other than colour scheme, reduced motion, orientation and width or height ranges; and
  `@container`.
- `display` other than `flex` (`grid`, `inline`, `table`, `contents`, `none`), `grid-*` and `float`.
- `position: fixed` and `sticky`, `z-index`, per-corner radii and per-side border colours or widths, and
  per-axis overflow.
- `filter`, `backdrop-filter`, `mix-blend-mode`, `font-family` (use the `font` prop), `letter-spacing`,
  `text-decoration`, `text-transform`, `animation`, a non-zero `transition-delay`, and descendant or
  sibling selectors.
