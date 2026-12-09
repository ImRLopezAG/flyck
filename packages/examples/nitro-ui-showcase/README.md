# Nitro UI Showcase

NitroUI's official example app ([margelo/nitro-ui `apps/example`](https://github.com/margelo/nitro-ui/tree/main/apps/example)) rebuilt on flyck's file router. Each upstream screen is a route; the screens keep upstream's layout, styling and behaviour.

## Run it

From the repository root:

```sh
bun install
bun run build                 # native bundles read flyck from packages/flyck/dist
cd packages/examples/nitro-ui-showcase
bun run ios -- --device <simulator UDID>
bun run android -- --device <emulator serial>
```

Harness tests: `bunx nitro-ui test --platform ios` (or `--platform android`).

Deep links use the `nitrouishowcase` scheme, for example `nitrouishowcase://examples/colors`.

## Routes

| Path                                          | File                                         | Upstream                                 |
| --------------------------------------------- | -------------------------------------------- | ---------------------------------------- |
| `/`                                           | `routes/index.tsx`                           | redirects to `/examples`                 |
| tabs                                          | `routes/_tabs.tsx`                           | `Tab.Navigator`                          |
| `/examples`                                   | `routes/_tabs/examples/index.tsx`            | `HomeScreen` (Examples tab)              |
| `/examples/scroll-content-offset`             | `scroll-content-offset.tsx`                  | `ScrollContentOffsetScreen`              |
| `/examples/images`                            | `images/index.tsx`                           | `ImagesScreen`                           |
| `/examples/images/$imageId`                   | `images/$imageId.tsx`                        | `ImageDetailScreen`, shared element      |
| `/examples/animations`                        | `animations.tsx`                             | `AnimationsScreen`, zoom back on Android |
| `/examples/typography`                        | `typography.tsx`                             | `TypographyScreen`                       |
| `/examples/text-input`                        | `text-input.tsx`                             | `TextInputScreen`                        |
| `/examples/linear-gradient`                   | `linear-gradient.tsx`                        | `LinearGradientScreen`                   |
| `/examples/shadows`                           | `shadows.tsx`                                | `ShadowsScreen`                          |
| `/examples/colors`                            | `colors.tsx`                                 | `ColorsScreen`, red header tint          |
| `/examples/appearance`                        | `appearance.tsx`                             | `AppearanceScreen`                       |
| `/examples/masked-view`                       | `masked-view.tsx`                            | `MaskedViewScreen`                       |
| `/examples/list`                              | `list.tsx`                                   | `ListScreen`                             |
| `/examples/scroll-view`                       | `scroll-view.tsx`                            | `ScrollViewScreen`                       |
| `/examples/scroll-view-sheet`                 | `scroll-view-sheet.tsx` (sheet)              | `ScrollViewSheet`                        |
| `/examples/platform`                          | `platform.tsx`                               | `PlatformScreen`                         |
| `/examples/modal?depth=n`                     | `modal.tsx` (modal)                          | `ModalScreen`                            |
| `/examples/nested-modal`                      | `nested-modal.tsx` (modal)                   | `NestedModal`                            |
| `/examples/nested-modal-platform`             | `nested-modal-platform.tsx`                  | `NestedModalPlatform`                    |
| `/examples/sheet-options?depth=n`             | `sheet-options.tsx` (sheet)                  | `SheetOptions`                           |
| `/typography`                                 | `routes/_tabs/typography/index.tsx`          | Typography tab                           |
| `/split`, `/split/$note`, `/split/info/$note` | `routes/_tabs/split/` (`navigator: "split"`) | Split tab (`SplitViewScreen`)            |

The screen bodies live in `src/screens/`, close to upstream's files so the two can be diffed. Navigation goes through flyck: `Link` rows (`src/components/Item.tsx`), `useNavigate`, and screen options on each route (`screen`, `presentation`, `sheet`).

## Assets

Everything upstream bundles is in `public/`, the folder flyck reads framework-managed assets from:

- `public/icon/`: upstream's app icon, with its dark and tinted variants. `flyck setup` writes the iOS AppIcon set and the Android adaptive icon from it.
- `public/splash/`: the Nitro mark on upstream's launch colours (rendered to PNG from `nitro_mark.svg`), plus upstream's grid tiles.
- `public/fonts/`: Abel Regular, under the SIL Open Font License (`OFL.txt`).
- `public/images/`, `public/icons/`, `public/nitro.svg`: the gallery images and tab icons the screens import.

## Differences from upstream

- **Nested modal.** Upstream presents a modal with its own stack. flyck presents modals on the root stack, so the nested modal's second screen is pushed as another route rather than inside a stack of the modal's own.
- **Split view placeholder.** Upstream shows "Select a note" in the detail column until a note is picked. flyck's split layout has no placeholder option, so the column stays empty.
- **Row press animation.** Upstream's home rows shrink slightly while pressed. The rows here are flyck `Link`s, which own their gestures, so they have no press animation.
- **Splash.** Upstream's launch screen tiles a grid behind the mark and fades it. flyck's splash is a colour and a centred image, so the grid and fade are left out.
- **Android icon.** Upstream's Android project keeps the default launcher icon; here the same icon as iOS is used, on Nitro orange.
- **Harness tests.** Upstream's networking, MMKV and WebSocket harnesses test other Nitro packages and need its test servers; they are not ported. Its list scroll offset harness tests the renderer, not routing. The harness here checks that every route renders and navigates in sync with native.

## Attribution

The screens, images, icons and splash artwork are ported from [margelo/nitro-ui](https://github.com/margelo/nitro-ui), used under the MIT License:

```
MIT License

Copyright (c) 2026 Margelo

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
of the Software, and to permit persons to whom the Software is furnished to do
so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

[Abel Regular](https://github.com/google/fonts/tree/main/ofl/abel) by Matthew Desmond is distributed unchanged under the SIL Open Font License 1.1; see `public/fonts/OFL.txt`.
