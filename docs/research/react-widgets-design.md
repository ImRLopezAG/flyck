# Home-screen widgets in React

Design note, December 2026. How flyck apps write home-screen widgets as React components, with
TanStack-style declarations and file conventions. This note covers the API, the layout format the
widget extension draws, codegen and native registration, refresh budgets, theming, and the
stand-alone rule. It ends with what comes later and the open questions. The first slice, one
widget end to end on iOS and Android, ships with it.

It builds on [Live activities across devices](./live-activities-across-devices.md) and the
`flyck add widget` scaffold from #50. That scaffold remains the way to write a native widget by
hand, and the React path is now the main one.

## Summary

- A widget is a React component in a `*.widget.tsx` file under the routes folder, beside the
  feature that owns it. Its id is the file name without the suffix.
- `createWidget("next-order")({ families, validateData, component })` declares it, in the
  `createFileRoute` style. `useWidget({ from: "next-order" })` and `getWidget("next-order")` use it
  from anywhere, typed by a generated registry. No code ever imports the widget file.
- React runs only in the app. `setData` renders the component to a small, versioned JSON layout,
  stores it through the existing `setWidgetData` storage, and reloads the widget. A prebuilt
  renderer in the widget extension draws that JSON: SwiftUI on iOS, Glance on Android. Apps write
  no Swift or Kotlin per widget.
- `flyck setup` registers one native widget kind per file, with its families.
- Background tasks get the same convention: `*.task.ts` beside routes, with ids from the file name.
  `src/tasks/` keeps working.

## File conventions

```text
src/
  router.ts                      # exports getRouter(); the only entry file
  app/                           # routesDirectory: "app"
    global.css                   # the Tailwind stylesheet; never a route
    __root.tsx
    index.tsx
    today.widget.tsx             # app-wide widget, id "today"
    orders/
      index.tsx
      $id.tsx
      next-order.widget.tsx      # owned by orders, id "next-order"
      sync-orders.task.ts        # owned by orders, id "sync-orders"
      modules/                   # routeFileIgnorePattern: helpers, never routes
        eta.ts
        OrderRow.tsx
  components/  lib/  server/     # global code
```

With `"routesDirectory": "app"` and
`"routeFileIgnorePattern": "(^|/)(modules|__tests__)(/|$)"`:

- Any `*.widget.tsx` or `*.task.ts` under the routes folder is a suffix file. The route scan,
  route scaffolding and `isRouteFile` skip it, and the package that owns the suffix collects it.
  This lives in `flyck/plugin` (`suffixFiles.ts`), so the route generator never sees these files.
- Ids are the file name without the suffix, in lowercase words joined by hyphens. Ids are global:
  two files with one id fail the build, naming both paths. Task ids must also be unique across
  `src/tasks/` and `*.task.ts`.
- Paths `routeFileIgnorePattern` matches are skipped for suffix files too. A widget inside
  `modules/` is not collected, because `modules/` holds helpers.
- Where a file sits is organization only. A widget works whichever route is open, or when none is.
- A route file named `foo.widget.tsx` or `foo.task.ts` used to be the flat route `/foo/widget`.
  It is no longer a route. This is a small break, noted in the changeset.

## Declaration API

```tsx
// src/app/orders/next-order.widget.tsx
import { createWidget, Link, Text, VStack } from "@flyck/activity/widget";
import { etaLabel } from "./modules/eta";

export const Widget = createWidget("next-order")({
  families: ["small", "medium"],
  title: "Next order", // optional; defaults to the id in words
  description: "When your next order arrives.", // optional
  validateData: (data: { id: string; eta: number }) => data, // or a Standard Schema
  component: ({ data, family }) => (
    <Link to="/orders/$id" params={{ id: data.id }}>
      <VStack spacing={4}>
        <Text font="caption" color="secondary">
          Next order
        </Text>
        <Text font="title">{etaLabel(data.eta)}</Text>
      </VStack>
    </Link>
  ),
});
```

- **`createWidget(id)(options)`** is curried like `createFileRoute`, so the id is a literal type
  and the options infer from `validateData`. The plugin checks that the id matches the file name,
  as `checkRoutePaths` does for routes.
- **`validateData`** takes a function or a [Standard Schema](https://standardschema.dev) (Zod,
  Valibot, ArkType), like `validateSearch`. The input type is what `setData` accepts, and the
  output type is what the component draws and `useWidget().data` returns. Validation must be
  synchronous.
- **`families`** is a literal list of `"small" | "medium" | "large"`. `setup` reads it from source
  without running the file, so it has to be a literal. `title` and `description` must be string
  literals too.
- **`component`** is a pure function of `{ data, family }`. It can use function components,
  fragments, lists and conditionals. It cannot use hooks, state or effects, because nothing
  re-renders.

### Primitives

`@flyck/activity/widget` has a deliberately small set. Each is also exported from the entry with
its props type.

| Primitive               | Props                                                                        | iOS                                           | Android (Glance)                               |
| ----------------------- | ---------------------------------------------------------------------------- | --------------------------------------------- | ---------------------------------------------- |
| `VStack`, `HStack`      | `spacing`, `alignment`, `padding`, `background`                              | `VStack` / `HStack`                           | `Column` / `Row` with spacers                  |
| `Text`                  | `font` (Dynamic Type style), `weight`, `color`, `lineLimit`; string children | `Text` with `.font`, `.fontWeight`            | `Text` with a size per style                   |
| `Gauge`, `ProgressView` | `value`, `min`, `max`, `style: "linear" \| "circular"`, `label`, `color`     | `Gauge` (circular capacity) or `ProgressView` | `LinearProgressIndicator`; no determinate ring |
| `Spacer`                | `minLength`                                                                  | `Spacer`                                      | `Spacer` with `defaultWeight()`                |
| `Link`                  | typed `to`, `params`, `search`, `hash`                                       | `Link(destination:)`; small: `widgetURL`      | `clickable(actionStartActivity(VIEW url))`     |

`Link` is typed against the route tree like flyck's `Link`. It renders through `widgetUrl`, so the
app receives the tap with `source: 'widget'`. A small widget is one tap target on iOS, so the
renderer also sets `widgetURL` to the first link in the layout. A tap anywhere else on the widget
opens that link on both platforms, or the app when there is no link.

## Using a widget: by id, from anywhere

```tsx
import { getWidget, useWidget } from "@flyck/activity";

function OrderScreen() {
  const order = useWidget({ from: "next-order" });
  order.data; // { id: string; eta: number } | undefined, kept across launches
  order.setData({ id: "42", eta: 12 });
  order.setData((previous) => ({ ...previous!, eta: previous!.eta - 1 }));
  order.reload();
  await order.isInstalled();
}

// Outside React: tasks, push handlers, stores.
getWidget("next-order").setData({ id: "42", eta: 11 });
```

- The plugin writes `widgets.gen.ts` beside `routeTree.gen.ts`. It augments flyck's `Register`
  with `widgets: { "next-order": typeof Widget0; ... }`, using type-only imports of each file's
  `Widget`. `WidgetId`, `WidgetInput<Id>` and `WidgetData<Id>` read it. A wrong id or a wrong data
  shape is a type error (see `packages/type-tests/test/widgets.test-d.tsx`). Before the app has
  widgets, any string is accepted.
- At runtime a virtual module, `virtual:flyck/widgets`, imports each file's `Widget` and calls
  `registerWidgets`. The plugin injects it at the top of the router entry, after the package's own
  registration, so `getWidget` works as soon as the bundle starts, before any screen renders. An
  unknown id throws with the list of the app's widgets.
- `data` is read synchronously from storage on first use (`getWidgetData`), so it survives
  restarts. `useWidget` subscribes through `useSyncExternalStore`.

## How it renders

```text
setData(input) ─► queue (one per widget, flushed in a microtask)
                    │
                    ▼
       validate ─► render component per family ─► JSON payload
                    │
          unchanged payload? ─► stop
                    │
              write flyck.widget.<id>  (App Group UserDefaults / flyck.widgets prefs)
                    │
       layout or palette changed AND installed? ─► reloadWidgets(<Kind>)
```

The renderer is not a React reconciler. A widget's component is a pure function, so
`renderLayout` walks the element tree. It calls function components, flattens fragments and arrays,
and turns each primitive into a node through the primitive's `toNode`. A host element (`<div>`) or a
hook failure throws with a message naming the component. This is about 80 lines with no
`react-reconciler`, and it is synchronous, so `setData` can render every family in one go.

### Refresh budget

- **Coalescing.** Several `setData` calls in one tick render once and reload once. Updaters chain
  in order.
- **No change, no reload.** An identical payload is not written. A payload whose layout and palette
  are unchanged is written, because the data is kept for `useWidget`, but not reloaded. WidgetKit
  allows roughly 40–70 reloads a day for a widget (reloads while the app is in the foreground don't
  count), and every Android update wakes the launcher.
- **Not installed, not reloaded.** `installedWidgetKinds()` asks `WidgetCenter.getCurrentConfigurations`
  on iOS, and `AppWidgetManager.getAppWidgetIds` per receiver on Android. A widget nobody added is
  only stored, so it draws current data when someone adds it. If the question fails, flyck reloads,
  which costs at most one redraw.
- Timelines (`.never` policy, `updatePeriodMillis="0"`) mean a widget changes only when the app
  writes. Scheduled entries are designed later (below).

## The layout format (version 1)

What is stored under `flyck.widget.<id>`:

```json
{
  "v": 1,
  "data": { "id": "42", "eta": 12 },
  "families": {
    "small": {
      "type": "link",
      "url": "helloworld:///orders/42?flyck-source=…",
      "children": [
        {
          "type": "vstack",
          "spacing": 4,
          "children": [
            { "type": "text", "text": "Next order", "font": "caption", "color": "secondary" },
            { "type": "text", "text": "12 min", "font": "title", "weight": "bold" }
          ]
        }
      ]
    }
  },
  "palette": { "theme.primary": { "light": "#4f46e5", "dark": "#818cf8" } }
}
```

| Node              | Fields                                                                       |
| ----------------- | ---------------------------------------------------------------------------- |
| `vstack`/`hstack` | `spacing?`, `align?`, `padding?`, `background?`, `children`                  |
| `text`            | `text`, `font?`, `weight?`, `color?`, `lineLimit?`                           |
| `gauge`           | `value` (0–1, already scaled from `min`/`max`), `style?`, `label?`, `color?` |
| `spacer`          | `minLength?`                                                                 |
| `link`            | `url`, `children`                                                            |

Unset props are omitted, so the payload holds no `null`s. Readable keys cost a few hundred bytes,
and App Group storage has no practical limit. Live Activities have a 4 KB limit, which is a
separate concern (below).

### Evolution rules

The app and its extension ship in one build, so they normally agree. The risk is old data: a
payload written by version N of the app stays on disk until the new version writes again, and it
can be drawn by version N+1's renderer.

1. **Within a version, additive only.** New node types and new optional fields may be added. A
   renderer skips a node type it doesn't know and ignores fields it doesn't know. Both renderers do
   this today (`FlyckNode.unknown`, `FlyckNode.Unknown`).
2. **A change in meaning bumps `v`.** Examples are renaming a field, changing units, or making a
   field required. A renderer draws every version up to its own. If it finds a newer `v`, it shows
   the widget's title and "Open the app to update" rather than guessing.
3. **Renderers keep old decoders.** When `v` becomes 2, the renderer still decodes 1, because the
   app may not have run since the update.
4. **The TypeScript types in `layout.ts` are the source of truth.** Renderer tests decode fixtures
   generated from them.

## Codegen and native registration

| What                     | When                                    | Where                                                                                  |
| ------------------------ | --------------------------------------- | -------------------------------------------------------------------------------------- |
| `widgets.gen.ts` (types) | bundler `buildStart`, file add / remove | beside `routeTree.gen.ts`, git-ignored                                                 |
| `virtual:flyck/widgets`  | every bundle                            | injected at the top of the router entry                                                |
| Widget kinds, renderer   | `flyck setup`                           | `ios/FlyckWidgets/` (one extension); `android/.../widgets/FlyckWidgets.kt` + receivers |

- **iOS.** One WidgetKit extension, `FlyckWidgets`, created with the same pbxproj writer
  `flyck add widget` uses: a file-system-synchronized folder, embedded in the app, signed with the
  App Group. Setup rewrites two files on every run. `FlyckWidgetRenderer.swift` is the prebuilt
  renderer, shipped in the package's `widget-renderer/`. `FlyckWidgets.swift` is generated and
  holds one `Widget` struct per file (`kind: "NextOrderWidget"`, `.supportedFamilies` from
  `families`) in one `@main WidgetBundle`, nested past ten widgets. One extension instead of one per
  widget keeps the build and the app size flat as widgets are added.
- **Android.** Setup writes `FlyckWidgets.kt` (the renderer plus one
  `class NextOrderWidget : FlyckWidgetReceiver("next-order", listOf("small"), "Next Order")` per
  file), one `appwidget-provider` XML per widget sized from its smallest family, one strings file,
  and the receivers between markers in `AndroidManifest.xml`. The Gradle changes (Compose compiler
  plugin, `glance-appwidget`) are the ones `add widget` makes.
- **Kinds.** `next-order` becomes `NextOrderWidget` on both platforms, the name
  `flyck add widget next-order` would use. `reloadWidgets` matches the kind on both platforms (the
  WidgetKit kind, the receiver's class name). Don't give a React widget and a hand-written one the
  same id.
- A new or removed widget file needs `flyck setup` and a native build. Changing a widget's
  component needs neither: the next `setData` draws the new layout.

## Theming

Colours travel as names and resolve in the extension, so the widget follows the system appearance
while the app is closed:

- **Label colours** `primary`, `secondary`, `tertiary` map to `label` / `secondaryLabel` /
  `tertiaryLabel` on iOS, and to Glance's `onSurface` / `onSurfaceVariant` / `outline` on Android.
  Glance's `GlanceTheme` uses the device's dynamic colours on Android 12+.
- **Tints** `accent`, `red`, `orange`, … `gray` map to SwiftUI's system colours and to fixed
  day/night pairs on Android.
- **Theme colours** `theme.primary`, `theme.card`, … come from the app's `defineTheme`. At
  `setData` time the store reads `getTheme("light")` and `getTheme("dark")`, and writes the colours
  the layout names into `palette`, in both schemes. The renderer builds a dynamic `UIColor` on iOS
  and a day/night `ColorProvider` on Android. Values that `defineTheme` leaves as system names
  (`systemBlue`, `onSurface`) resolve to the platform colour.
- `#rrggbb` literals are the same in both schemes.

The widget background is the system's (`containerBackground` on iOS 17,
`GlanceTheme.colors.widgetBackground` on Android).

## The stand-alone rule

A widget file is rendered without the app's screens, and a task runs in a background launch.
Either may import its primitives, types, packages and small helpers. Neither may reach a route
file, the router entry, the generated route tree, or the packages `flyck`, `@flyck/ui`,
`nitro-ui-renderer`, `nitro-ui-core` and `react-native`.

`suffixFilesPlugin` checks this at `buildEnd`. It walks each suffix file's static imports in the
module graph (`getModuleInfo().importedIds`). It follows app files and checks packages by name,
from the nearest `package.json`, which also covers workspace packages compiled from source. The
error shows the chain:

```text
src/app/orders/next-order.widget.tsx must stand alone: it reaches src/app/orders/$id.tsx
(src/app/orders/next-order.widget.tsx -> src/app/orders/modules/eta.ts -> src/app/orders/$id.tsx).
A widget renders to a layout without the app's screens, so it may import widget primitives, types
and small helpers, but not route files, the router or modules that pull them in. Move what it needs
into a helper both can import.
```

Type-only imports are erased before the graph exists, so `import type` from a route is allowed.

## Dev-server scaffolding

While the dev server runs, an empty new `*.widget.tsx` is filled with a `createWidget("<id>")`
template, and an empty `*.task.ts` with a `defineTask` template. This mirrors `routeTemplate`. Each
package's plugin handles its own suffix in `watchChange`, and the shared helper is
`scaffoldSuffixFile`. Adding or removing a widget file also rewrites `widgets.gen.ts`.

## Tasks: `*.task.ts`

`scanTasks` now returns `src/tasks/*.ts` (unchanged) plus every `*.task.ts` under the routes
folder, with ids unique across both. `flyck setup` registers both kinds natively. Task files get
the same stand-alone check and scaffolding. Nothing changes for existing apps.

## Prior art

| Library                                                                                   | How JSX reaches the widget                                                                                                           | Borrowed                                                                                                           | Avoided                                                                                                                                                              |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Expo Widgets](https://docs.expo.dev/versions/latest/sdk/widgets/) (`expo-widgets`)       | `createWidget` with `@expo/ui` SwiftUI/Compose components; since SDK 56 the component runs in a separate JS runtime in the extension | A `createWidget` declaration and SwiftUI-named primitives; Live Activity slots as separate layouts later           | A JS runtime in the extension: memory and launch cost in a process the system limits tightly. Widget files marked by a `'widget'` directive rather than by file name |
| [Voltra](https://www.use-voltra.dev/)                                                     | Custom React renderer turns JSX into compressed JSON; native code rebuilds SwiftUI/Glance; server renderers for pushes               | The core model: JSX → JSON in the app, one prebuilt native renderer, no JS in the extension; checking payload size | Compression and numeric ids for home-screen widgets (App Group storage has room; readable JSON is easier to debug). Revisit for Live Activities (4 KB)               |
| [react-native-android-widget](https://saleksovski.github.io/react-native-android-widget/) | `FlexWidget`/`TextWidget` JSX rendered to `RemoteViews` in a headless JS task                                                        | Rendering every size from one component; a loading state until the app writes                                      | Waking the JS runtime from the widget (reported ANRs on cold start); Android-only primitives                                                                         |
| `flyck add widget` (#50) and `expo-apple-targets`-style native targets                    | Hand-written SwiftUI / Kotlin reading shared JSON                                                                                    | The App Group plumbing, the pbxproj writer, the Glance Gradle setup                                                | Per-widget Swift and Kotlin as the default; kept as the escape hatch                                                                                                 |

What flyck adds: file-based discovery beside the feature that owns the widget, ids from file names,
typing through `Register` like routes and flags, the build-time stand-alone check, and refresh
rules (coalescing, unchanged layouts, installed check) in the store, not in app code.

## Designed later

- **Live Activities as `*.activity.tsx`**, with `useLiveActivity({ from })` and the same renderer
  for island views. The declaration would take one component per slot (`lockScreen`,
  `compactLeading`, `compactTrailing`, `minimal`, `expanded`), each rendered to the same node
  format. The 4 KB ActivityKit limit means the payload needs size checks, probably short keys, and
  perhaps compression (Voltra's approach). The existing typed fields (`title`, `shortText`,
  `progress`, `endsAt`) stay as the Android Live Update mapping. `.activity.tsx` is not reserved
  yet. Reserving it would turn `foo.activity.tsx` routes into non-routes, so it lands with the
  feature.
- **Timelines.** `setTimeline([{ at, data }])` would render each entry, store an array, and have
  the provider return dated entries with `.atEnd`. A countdown would also need `Text(date, style:)`
  as a primitive.
- **Per-instance configuration.** An `AppIntentConfiguration` on iOS and a configuration activity on
  Android, with a typed `configure` option. Data would be keyed by instance.
- **Interactive buttons.** iOS 17 `Button(intent:)` and Glance `actionRunCallback`, calling back
  into a registered handler, probably a `*.task.ts`-style background entry.
- **Devtools Widgets panel.** It would list registered widgets, the last payload and the installed
  state, show each family drawn in a web renderer of the same JSON, and let you edit data live.
- **`renderWidget()` in `@flyck/testing`.** A wrapper around `renderLayout` with the app's router
  for `Link`, with snapshot helpers.
- More primitives: `Image` (SF Symbols / drawables, then bundled assets), `ZStack`, a date `Text`,
  and `frame`.

## Open questions

- **One extension or one per widget on iOS?** One is simpler and smaller. Per-widget extensions
  would only matter for very different memory profiles, which a JSON renderer doesn't have.
- **Android circular gauge.** Glance has no determinate ring. Options are a bitmap drawn in the
  receiver, or keeping the bar. The slice keeps the bar.
- **Stale stored data across schema changes.** If `validateData`'s output type changes between app
  versions, `useWidget().data` from disk can have the old shape until the next `setData`. Should the
  store re-validate on read, and drop the data when validation fails?
- **Force-stopped apps on Android.** Glance re-renders in the app's process, and Android delivers no
  broadcasts to a force-stopped app. On the emulator, a dark-mode switch after a force-stop showed
  Glance's loading layout until the app was opened. After a close from Recents, it redrew correctly.
  Building `RemoteViews` with day/night colour resources directly, instead of through a Glance session,
  would let the launcher switch colours without the app. Is that worth giving up Glance?
- **Push updates.** Rendering on a server, as Voltra does, would let a push update a widget with the
  app closed. That needs the renderer to run outside the app with the route tree available for
  `Link`, or `Link` URLs computed before the push.
- **Families beyond the system ones.** Lock-screen accessory families on iOS (`accessoryCircular`,
  `accessoryRectangular`), and how they map on Android, which has none.

## Sources

- Expo: [Widgets reference](https://docs.expo.dev/versions/latest/sdk/widgets/),
  [iOS widgets and Live Activities are stable in Expo SDK 56](https://expo.dev/blog/ios-widgets-and-live-activities-in-expo),
  [examples/with-widgets](https://github.com/expo/examples/tree/master/with-widgets).
- Voltra: [Introduction](https://www.use-voltra.dev/getting-started/introduction),
  [Building Voltra: Renderer](https://www.chmal.it/blog/building-voltra-renderer).
- react-native-android-widget: [registerWidgetTaskHandler](https://saleksovski.github.io/react-native-android-widget/docs/api/register-widget-task-handler),
  [issue #165 (headless task ANR)](https://github.com/sAleksovski/react-native-android-widget/issues/165).
- Apple: [WidgetKit](https://developer.apple.com/documentation/widgetkit),
  [Keeping a widget up to date](https://developer.apple.com/documentation/widgetkit/keeping-a-widget-up-to-date),
  [`WidgetCenter.getCurrentConfigurations`](<https://developer.apple.com/documentation/widgetkit/widgetcenter/getcurrentconfigurations(_:)>).
- Android: [Jetpack Glance](https://developer.android.com/develop/ui/compose/glance),
  [App widget sizing](https://developer.android.com/develop/ui/views/appwidgets/layouts).
- [Standard Schema](https://standardschema.dev).
