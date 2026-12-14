# Editable New York controls for Flyck

Use the [stock shadcn GitHub registry](https://ui.shadcn.com/docs/registry/github) in a Flyck starter. These are local React components backed by Nitro views on iOS and Android. The system controls in `@flyck/ui` stay available.

## Install one styling engine

Start in the app root with an existing `src/` and the starter versions of React, Nitro UI, Flyck, `@flyck/ui` and `@flyck/style`. Keep the existing `flyck/plugin` entry in `app.json`. Append either `"@flyck/style/plugin/tailwind"` or `"@flyck/style/plugin/stylex"` to `bundler.plugins`. Tailwind uses the default v4 spacing scale. If you already have a global stylesheet, keep its Tailwind import. Restart the bundler after changing plugins.

Use the full commit SHA of the published registry revision. The example pins the tested implementation commit. Once published to the default branch, omitting the entire `#ref` selects its latest revision.

```sh
ref=989f2abe854e7bf8e18d09ecf0eccc0e8be30dd7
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

## Additional native items

The UI catalog contains 59 families. Append `-tailwind` or `-stylex` to each stem below. The [fixture](tests/fixture.tsx) shows the imports and props for each family. Use the same revision for every item in an app. The shared layouts use the chosen engine, and the palette sets colors for the editable surfaces. Platform pickers, alerts, menus, sliders and text editors retain the host theme and interaction conventions.

### Forms and feedback

- **native-select, radio-group** take a label, unique label/value options, a controlled value and onValueChange. Use null for an unselected radio group. The picker requires a matching option.
- **checkbox, toggle, toggle-group** use checked, pressed or value respectively. A mixed checkbox uses a labeled action because the native checkbox accepts booleans. ToggleGroup accepts single or multiple selection.
- **input-group, input-otp, textarea** use a label, value and onChangeText. Add a prefix, suffix or clearable action to InputGroup. InputOTP uses one native autofill editor for 1–12 digits. The indicators show occupied slots. Textarea delegates growth and scrolling to the native multiline editor.
- **date-picker** takes local calendar dates in YYYY-MM-DD form, including min and max. **slider** requires a finite range and a step that divides it evenly into at most 16,777,216 ticks. The native slider reports a normalized position or tick index. The visible label and callback use domain values.
- **progress, spinner, skeleton** show a bounded fraction, a labeled busy indicator or a placeholder. Progress rounds the visible percentage down in five-point increments. Reduced motion leaves a static label and placeholder.
- **alert, empty, item** support title, description and custom actions. Supply an action for Alert or Empty and actions for Item. Apps own announcements for dynamic status changes.
- **sonner** provides useSonner() and a standalone toast with success, error and dismiss methods. Both share the Toast queue. Use the hook for the route palette.

### Actions and overlays

- **accordion, collapsible** use Trigger and Content slots. Give each AccordionItem a unique nonempty value. Multiple mode takes an array. Collapsible uses open/onOpenChange.
- **alert-dialog** accepts options with title, action, onConfirm and optional destructive, cancel and onCancel fields. Call showAlertDialog for an imperative native confirmation. **drawer** uses Sheet slots with a Drawer prefix and native bottom dismissal.
- **dropdown-menu, context-menu, menubar** use native menu actions with title and onPress. Checked state uses a glyph. ContextMenu adds an explicit alternative to long press. Menubar combines its menus on compact screens.
- **popover, hover-card, tooltip** pair Trigger and Content with the family prefix. These components call usePreventRemove and require a Flyck screen. Mount Content last in a full-window route outside scrolling content. The panel measures its trigger when opened and on viewport, keyboard and inset changes. Dismiss it if the anchor moves independently. Screen readers get a native sheet. Tap opens previews and hints. Tooltip also supports long press.
- **command, combobox** search local items by label, group and keywords. Use unique values, place related items together and keep lists bounded. Return chooses the first enabled match. Combobox presents Command in a sheet. Apps own recent items, asynchronous loading and keyboard bindings.

### Layout and data

- **typography, kbd, direction** provide scaled text variants, shortcut hints and logical direction. DirectionProvider accepts dir or locale. Native text handles bidirectional runs. Kbd does not register shortcuts.
- **aspect-ratio, button-group, scroll-area** constrain a positive ratio, join buttons with stable ids and scroll bounded children. Use a recycling list for long feeds.
- **breadcrumb, navigation-menu, pagination** use callbacks for routing. Pass ancestors and current, navigation items with stable ids, or a one-based page and pageCount. PaginationLoadMore supports feeds.
- **carousel, tabs** use a native Pager or SegmentedControl. Give Carousel one element per page. Tabs take id, title and render per item. Keep durable state above the active panel, which unmounts on selection changes.
- **resizable** divides a bounded container between first and second. A native slider adjusts the first pane percentage. Persist size via onSizeChange. Panes stack on compact screens.
- **table** renders small text grids with shared column weights, rows and getRowId. Compact and screen-reader modes pair headers with values. **chart** renders signed native bars, retaining the largest magnitude per bucket up to 48 bars. A slider visits individual samples. The paged table keeps all values available. Supply immutable data with finite values.

Flyck Motion handles disclosure, anchored panel, tab and chart-table entrances, button feedback and skeleton opacity. The OS owns native paging, selection and modal transitions. Desktop pointer hover, hardware shortcut dispatch and automatic focus restoration are outside these wrappers. Verify focus and provide equivalent touch actions in the host route.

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

The GitHub test copies the starter twice, installs every non-AI UI item via CLI, compares bytes and file inventories, checks imports against starter dependencies plus Avatar’s required image module, type-checks installed TSX against workspace sources, repeats an add and previews an edited button. The reference tests compile [16 scenes](tests/fixture.tsx) with both real style plugins, both platform targets, light and dark, at 390 and 1024 logical units. They compare recorded native props with deterministic host doubles and check reference dimensions, typography, colors and states. They do not measure rendered pixels.

For captures on main, install the fixture imports with one suffix, copy the fixture beside them and render one Fixture per full-screen route with explicit mode and scene. Match viewport, crop, scale, text settings, date, appearance and platform. Use the same scene in each engine. Compare against a reviewed same-size reference crop and the other engine with `bun registry/tests/compare.mjs reference.png actual.png`. It reports changed pixel count and maximum channel difference, fails any difference and rejects mismatched dimensions. No passing device baseline has been recorded. Evaluate text and icon rasterization separately before accepting new baselines.

System fonts, SF Symbols and Material drawables, platform text fields, native sheets and toasts can differ from the browser. Focus styling uses the explicit focused prop because TextField has no focus-change callback. Controls use ListItem for native press feedback and accessible state. Dialog and side panels switch to the native modal when a screen reader is active. Verify VoiceOver, TalkBack, hardware keyboard traversal, large type, safe areas, keyboard avoidance, shadow clipping and list recycling on hardware. No device parity or performance claim is made.
