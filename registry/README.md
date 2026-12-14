# Editable New York controls for Flyck

Use the [stock shadcn GitHub registry](https://ui.shadcn.com/docs/registry/github) in a Flyck starter. These are local React components backed by Nitro views on iOS and Android. The system controls in `@flyck/ui` stay available.

## Install one styling engine

Start in the app root with an existing `src/` and the starter versions of React, Nitro UI, Flyck, `@flyck/ui` and `@flyck/style`. Keep the existing `flyck/plugin` entry in `app.json`. Append either `"@flyck/style/plugin/tailwind"` or `"@flyck/style/plugin/stylex"` to `bundler.plugins`. Tailwind uses the default v4 spacing scale. If you already have a global stylesheet, keep its Tailwind import. Restart the bundler after changing plugins.

Use the full commit SHA of the published registry revision. The example pins the tested implementation commit. Once published to the default branch, omitting the entire `#ref` selects its latest revision.

```sh
ref=118b010335581867c62806438c08ebfd247b4662
npx --yes shadcn@4.24.1 add "ImRLopezAG/flyck/button-tailwind#$ref" "ImRLopezAG/flyck/card-tailwind#$ref"
```

For a StyleX app, use the same ref with the other suffix.

```sh
npx --yes shadcn@4.24.1 add "ImRLopezAG/flyck/button-stylex#$ref" "ImRLopezAG/flyck/card-stylex#$ref"
```

Each item includes all its local imports so a SHA pins shared files too. The two variants share targets. Choose one per app. The CLI writes to `src/components/ui` in a starter, or `components/ui` if there is no `src` directory. Regular adds work without `components.json`, web initialization, CSS generation or extra npm dependencies. Edit and commit the files. For upgrades, use a clean working tree. CLI 4.24.1 asks for configuration on preview. If absent, copy [this optional components.json](tests/components.json) to the app root for preview only, then inspect changes before choosing what to keep.

```sh
npx --yes shadcn@4.24.1 add "ImRLopezAG/flyck/button-tailwind#$ref" --dry-run
npx --yes shadcn@4.24.1 add "ImRLopezAG/flyck/button-tailwind#$ref" --diff src/components/ui/button.tsx
```

A shared layout or theme edit affects every local component. Avoid blanket overwrite. These files require no native rebuild on an existing compatible host. Add optional native modules through Flyck and rebuild when introducing one.

| Item stem                | Usage                                                                                                                                                                                                                                                                               |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| button                   | Text, icons or both. Six variants, xs through lg, matching icon sizes, loading, disabled, selected and explicit focus. Supply an accessible label for icon-only actions.                                                                                                            |
| card                     | CardHeader, CardTitle, CardDescription, CardAction, CardContent and CardFooter. Place CardAction directly under CardHeader.                                                                                                                                                         |
| field, label, input      | FieldLabel focuses the input. Place FieldLabel, Input, FieldDescription and FieldError directly inside Field. Input supports controlled value, native secure entry, autofill and return actions.                                                                                    |
| switch, badge, separator | Give Switch an accessibilityLabel. Use checked or defaultChecked. Badge supports text and icons. Separator supports both orientations.                                                                                                                                              |
| avatar                   | AvatarImage and AvatarFallback. Before installing Avatar, run `bunx flyck add image` and rebuild, even for fallback-only usage.                                                                                                                                                     |
| dialog, sheet            | Trigger, Content, Header, Title, Description, Footer and Close with the corresponding prefix. Use open/onOpenChange or defaultOpen. Mount the content as the last child of a full-screen Flyck route outside scrollers for backdrop and Back handling.                              |
| select                   | SelectTrigger with accessibilityLabel, SelectValue, SelectContent and string-labeled SelectItem slots. Use value/onValueChange or defaultValue. Options open in a native sheet.                                                                                                     |
| calendar                 | Local Gregorian dates, English labels, single selection, disabled dates and configurable week start. Pass selected and onSelect, or defaultSelected.                                                                                                                                |
| toast                    | Call useToast() in the route for window and palette ownership. The standalone toast() uses defaults. Both use the Flyck queue.                                                                                                                                                      |
| sidebar                  | Direct Sidebar and SidebarInset children in SidebarProvider. A drawer replaces the 256-unit rail on compact roots.                                                                                                                                                                  |
| data-table               | Pass data, columns with id/header/cell and optional compare, plus getRowId. Install `bunx flyck add list` for the native recycling host. Compact mode stacks label/value pairs. Set compact explicitly in a narrow pane. Keep persistent edits in controlled state keyed by row ID. |

```tsx
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { ThemeProvider } from "@/components/ui/theme";

export function Preferences({ save }: { save: () => void }) {
  return (
    <ThemeProvider palette="zinc">
      <Card>
        <CardHeader>
          <CardTitle>Preferences</CardTitle>
        </CardHeader>
        <CardFooter>
          <Button onPress={save}>Save changes</Button>
        </CardFooter>
      </Card>
    </ThemeProvider>
  );
}
```

Omit the provider for Neutral and system appearance. Set mode to light or dark for a subtree. Edit palette.ts for colors, layout.tsx for engine-specific styles and the component for its states and dimensions. Shared code uses native layout and style overrides where values depend on props. Flyck's Tailwind scanner may report unsupported CSS for the literal variant name `outline` and the native overflow value `hidden`. The components set borders and overflow through native props. Keep versions aligned because the components use Flyck kit hooks.

## Motion coverage

Install a Flyck version exporting `flyck/motion` before adding these files. No extra animation package, Babel plugin or native rebuild is needed on an aligned NitroUI 0.6 host. The same behavior ships in both Tailwind and StyleX items. Keep native press and motion targets on separate views when both need scale.

| Items                          | What moves                                                                                                                                   |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Button, Label                  | Native press and release with cancellation. Reduced motion keeps immediate opacity feedback. Disabled and loading buttons suppress presses.  |
| Calendar, Data Table           | Shared button feedback on navigation, dates and sortable headers. The month heading fades on change. Sorted and recycled rows remain stable. |
| Switch                         | Native track color timing and a spring for the thumb. The row retains its hit area and accessible checked state.                             |
| Field, Input                   | Validation text fades in and disabled opacity changes on the existing frame. Editing, focus and the caret stay native.                       |
| Dialog, Sheet, Sidebar         | Backdrop fade, dialog scale, directional panel travel and rail presence. Bottom sheets and screen reader modals use the system presenter.    |
| Select                         | Trigger chevron rotates. Options and triggers inherit button feedback. The picker stays in the native sheet.                                 |
| Toast                          | The existing presenter owns appearance, swipe and dismissal. Actions inherit button feedback.                                                |
| Avatar, Badge, Card, Separator | Static layout and content. No animation on recycled mounts or image requests.                                                                |

## Reference and verification

Reference snapshot taken 2026-12-14 from [New York v4](https://ui.shadcn.com/r/styles/new-york-v4/button.json). Substitute card, input, switch, dialog, select, sheet, calendar, sidebar, badge or table for button. Toast follows the [legacy New York item](https://ui.shadcn.com/r/styles/new-york/toast.json). The editable implementation is independent of the web DOM. The [official Neutral roles](https://ui.shadcn.com/r/colors/neutral.json) use OKLCH mapped to sRGB. Zinc, Slate, Gray and Stone apply the same role mapping to Tailwind v4 scales. The reference tests pin representative values independently of the editable palette. One rem maps to 16 logical units. Rounded md, lg and xl map to 8, 10 and 14. The visible default button height is 36 with a 44-unit outer target. Calendar cells use denser targets.

Run these checks from the repository after installing workspace dependencies.

```sh
bunx tsc -p registry
node --test registry/tests/data.test.ts registry/tests/registry.test.mjs
bun test --isolate registry/tests/*.test.jsx registry/tests/reference.test.js
bunx shadcn@4.24.1 registry validate
# Requires HEAD to be published on GitHub.
node registry/tests/github.mjs
```

The GitHub test copies the starter twice, installs every item via CLI, compares bytes and file inventories, checks imports against starter dependencies plus Avatar’s required image module, type-checks installed TSX against workspace sources, repeats an add and previews an edited button. The reference tests compile [nine scenes](tests/fixture.tsx) with both real style plugins, both platform targets, light and dark, at 390 and 1024 logical units. They compare recorded native props with deterministic host doubles and check reference dimensions, typography, colors and states. They do not measure rendered pixels.

For captures on main, install the fixture imports with one suffix, copy the fixture beside them and render one Fixture per full-screen route with explicit mode and scene. Match viewport, crop, scale, text settings, date, appearance and platform. Use the same scene in each engine. Compare against a reviewed same-size reference crop and the other engine with `bun registry/tests/compare.mjs reference.png actual.png`. It reports changed pixel count and maximum channel difference, fails any difference and rejects mismatched dimensions. No passing device baseline has been recorded. Evaluate text and icon rasterization separately before accepting new baselines.

System fonts, SF Symbols and Material drawables, platform text fields, native sheets and toasts can differ from the browser. Focus styling uses the explicit focused prop because TextField has no focus-change callback. Controls use ListItem for native press feedback and accessible state. Dialog and side panels switch to the native modal when a screen reader is active. Verify VoiceOver, TalkBack, hardware keyboard traversal, large type, safe areas, keyboard avoidance, shadow clipping and list recycling on hardware. No device parity or performance claim is made.
