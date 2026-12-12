# Notifications in React

Design note, December 2026. This note covers how flyck apps declare notifications in
`*.notification.tsx` files: a typed declaration, standard content built from data, and an optional
custom expanded view drawn natively. It follows the conventions of
[Home-screen widgets in React](./react-widgets-design.md): suffix files beside the feature that
owns them, ids from file names, a generated typed registry, no direct imports, dev-server
scaffolding, the stand-alone check, and JSX rendered in the app to versioned JSON that prebuilt
native renderers draw.

The note covers the API, the file conventions, the Android `RemoteViews` mapping and its limits,
the iOS Notification Content Extension, the shared layout format, push, and open questions.
Conversation notifications (Android `MessagingStyle` with `Person` and shortcuts, iOS
communication notifications through `INSendMessageIntent`) came from a separate change to
`@flyck/notifications` (#62). A declaration passes them through `content` (`conversation`), and
this note does not redesign them. On Android a conversation notification keeps its messaging
style: the renderer skips `expanded` when the request has a `conversation`, since a custom view
would replace the conversation layout.

## Summary

- A notification is declared in a `*.notification.tsx` file under the routes folder. Its id is the
  file name without the suffix.
- `createNotification("new-message")({ validateData, content, expanded?, collapsed? })` declares
  it. `content` builds the standard notification from the data: title, body, the route a tap
  opens, actions and Reply, and channel. `expanded` is an optional custom view made of the widget
  primitives.
- `notify({ from: "new-message", data })` shows it, and so does
  `getNotification("new-message").show(data)` outside React. Both are typed by a generated
  registry, so a wrong id or data shape is a type error. No code imports the notification file.
- **By default a notification uses the system's look.** Android skins such as One UI, and iOS,
  style it natively. `expanded` is opt-in.
- With `expanded`, `notify` renders the view to the widget layout JSON and sends it with the
  request:
  - **Android** draws it as `RemoteViews` inside `DecoratedCustomViewStyle`.
  - **iOS** draws it in a prebuilt Notification Content Extension, with the SwiftUI renderer that
    widgets use. It appears when the user long-presses or expands the notification. The banner
    stays the system's.

## File conventions

```text
src/app/
  chats/
    $chatId.tsx
    new-message.notification.tsx     # id "new-message"
    photo-message.notification.tsx   # id "photo-message", with an expanded view
    modules/
      avatar.ts                      # helpers; not collected
  orders/
    shipped.notification.tsx         # id "shipped"
```

These files follow the same rules as `*.widget.tsx` and `*.task.ts`. The shared code is
`flyck/plugin`'s `suffixFiles.ts`, which gains the `notification` kind.

- Any `*.notification.tsx` under the routes folder is a suffix file. The route scan, route
  scaffolding and `isRouteFile` skip it, and `@flyck/notifications/plugin` collects it with
  `scanSuffixFiles(…, "notification")`. A route file named `foo.notification.tsx` used to be the
  route `/foo/notification`, and it is no longer a route. The changeset notes this break.
- Ids are lowercase words joined by hyphens, and they are global. If two files have the same id,
  the build fails and names both files. `createNotification("<id>")` must match the file name.
- Paths that `routeFileIgnorePattern` matches (`modules/`, `__tests__/`) are not collected.
- While the dev server runs, an empty new `*.notification.tsx` is filled with a template.
  `scaffoldSuffixFile` does this.
- **The stand-alone rule.** A notification file may import its primitives, types, packages and
  small helpers. It may not reach route files, the router entry, the route tree, or `flyck`,
  `@flyck/ui`, `nitro-ui-*` and `react-native`. `suffixFilesPlugin` checks this at `buildEnd`,
  and the error shows the import chain. The reason is the same as for widgets: the view renders
  to a layout without the app's screens. A server or a service extension might render it later
  (see Push), so it has to stand alone.

## Declaration API

```tsx
// src/app/chats/photo-message.notification.tsx
import { createNotification, HStack, Image, Text, VStack } from "@flyck/notifications/notification";

export const Notification = createNotification("photo-message")({
  validateData: (data: { chatId: string; from: string; caption?: string; photo: string; avatar?: string }) => data,
  // The standard notification, built from the data.
  content: ({ data }) => ({
    title: data.from,
    body: data.caption ?? "Photo",
    to: "/chats/$chatId", // typed against the route tree, like `schedule`
    params: { chatId: data.chatId },
    channel: "messages",
    actions: [{ id: "reply", title: "Reply", textInput: true }],
  }),
  // Optional: the expanded view, drawn natively.
  expanded: ({ data }) => (
    <VStack spacing={6}>
      <HStack spacing={8}>
        <Image src={data.avatar} size={28} round />
        <Text font="headline">{data.from}</Text>
      </HStack>
      <Image src={data.photo} height={140} />
      {data.caption ? <Text lineLimit={2}>{data.caption}</Text> : null}
    </VStack>
  ),
});
```

- **`createNotification(id)(options)`** is curried like `createWidget`, so `id` is a literal type
  and the options are inferred.
- **`validateData`** takes a function or a Standard Schema, as widgets do. It must validate
  synchronously.
- **`content({ data })`** returns what `schedule` takes, minus `id` and `trigger`: `title`,
  `body`, `to`/`params`/`search`/`hash`, `channel`, `badge`, `actions` and `conversation`. `to` is a type parameter inferred from the
  returned object, so `params` is checked against that route, as in `schedule({ to, params })`.
- **`expanded({ data })`** and **`collapsed({ data })`** are optional. They are pure functions
  drawn with the widget primitives plus `Image`. As in a widget, hooks, state and effects are not
  allowed.
  - `expanded` is the large view: `setCustomBigContentView` on Android, the content extension on
    iOS.
  - `collapsed` replaces the one-line collapsed content. It is Android only (`setCustomContentView`),
    because iOS always draws its own banner.
- The file exports `Notification`. The plugin reads each file's `createNotification("<id>")` and
  whether it has `expanded`, without running it. The iOS extension's categories come from that
  check.

### Primitives

`@flyck/notifications/notification` re-exports the widget primitives (`VStack`, `HStack`, `Text`,
`Gauge`, `ProgressView`, `Spacer`) from `@flyck/activity/widget` and adds one of its own:

| Primitive | Props                                                                                              | Android                                              | iOS                                                       |
| --------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------- |
| `Image`   | `src` (an `http(s)://` or `file://` URL, or `{ uri }`), `size` or `width`/`height`, `round`, `fit` | `ImageView` with a bitmap loaded off the main thread | `AsyncImage`-style load, clipped to a circle when `round` |

`Link` is not offered: tapping a notification opens the route from `content`, on both platforms.
On iOS a content extension cannot open URLs other than the notification's own default action. A
link that worked only on Android would be a trap.

So `@flyck/activity` is a peer dependency for notification files. The layout code and the Swift
renderer live there, and widgets and notifications share them rather than copy them.

## Using a notification: by id, from anywhere

```ts
import { getNotification, notify } from "@flyck/notifications";

await notify({ from: "photo-message", data: { chatId: "c1", from: "Maya", photo: url } });
await notify({ from: "photo-message", data, id: "chat-c1", trigger: { seconds: 5 } }); // replaces chat-c1

// Outside React: tasks, push handlers, stores.
getNotification("photo-message").show(data, { trigger: { at: tomorrow } });
```

- `notify` and `show` resolve to the notification id. `cancel(id)` removes it, as before.
- The plugin writes `notifications.gen.ts` beside `routeTree.gen.ts`. That file augments `Register`
  with `notifications: { "photo-message": typeof Notification0; … }` using type-only imports.
  `NotificationId`, `NotificationInput<Id>` and `NotificationData<Id>` read from it. Until the app
  has notification files, any string is accepted.
- At runtime, `virtual:flyck/notifications` imports each file's `Notification` and calls
  `registerNotifications`. The plugin injects it at the top of the router entry, as with widgets.
  An unknown id throws an error that lists the app's notifications.
- `schedule()` stays the low-level call for one-off notifications without a file.

## How it renders

```text
notify({ from, data })
  │ validate(data)
  │ content({ data })                ─► title, body, href(to/params), actions, channel …
  │ expanded/collapsed({ data })     ─► renderLayout ─► { v, id, expanded, collapsed?, palette? }
  ▼
NativeNotificationRequest { …standard fields, kind: "photo-message", view: "<layout JSON>" }
  │
  ├─ Android: stored with the request (alarm-safe) ─► at delivery, images load on a worker thread
  │           ─► RemoteViews ─► DecoratedCustomViewStyle + setCustomBigContentView
  │
  └─ iOS: userInfo["flyck.view"] = layout JSON; categoryIdentifier = "flyck.view.photo-message"
          ─► the system shows the banner; a long-press loads FlyckNotificationViews
          ─► decodes the layout ─► FlyckNodeView (shared with widgets)
```

The renderer is the widgets' `renderLayout`, a walk over the element tree with no reconciler. The
palette is computed the same way: the `theme.*` colours the layout names are written in both
schemes, so dark mode resolves natively.

## Android: RemoteViews

A notification view has to be `RemoteViews`, and `RemoteViews` inflate only from layout resources,
using a fixed set of view classes. The library ships one tiny layout per node kind
(`res/layout/flyck_nv_*.xml`). The renderer inflates them and nests them with
`RemoteViews.addView`. Stacks are prebuilt `LinearLayout`s.

| Node     | View                                                          | How props map                                                                                                               |
| -------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `vstack` | `LinearLayout` (vertical)                                     | `align` → `setGravity`; `padding` → `setViewPadding`; `background` → `setBackgroundColor`                                   |
| `hstack` | `LinearLayout` (horizontal)                                   | the same; `align` top/center/bottom                                                                                         |
| `text`   | `TextView`                                                    | `font` → `setTextViewTextSize` (sp); `weight` ≥ semibold → a bold layout; `color`; `lineLimit` → `setMaxLines` + ellipsize  |
| `gauge`  | `ProgressBar` (horizontal), with an optional label `TextView` | `setProgressBar(id, 1000, value*1000)`; tint via `setColorStateList` on API 31+                                             |
| `spacer` | `View` with `layout_weight=1` (one layout per axis)           | `minLength` → padding                                                                                                       |
| `image`  | `ImageView`                                                   | the bitmap is decoded off the main thread, scaled to `size` × density, and clipped round when `round`; `setImageViewBitmap` |
| unknown  | nothing                                                       | skipped, as the widget renderers do                                                                                         |

`Chronometer` and `FrameLayout` are allowed in `RemoteViews` and reserved for later nodes: a
countdown `Text`, and a `ZStack`.

**Spacing.** Margins can be set only on API 31 and later (`setViewLayoutMargin`). The renderer
therefore adds a stack's `spacing` to each later child's leading padding, which works from
`minSdk` 26.

**Colours.** Named colours resolve natively:

- On API 31 and later, the renderer uses `setColorInt(id, "setTextColor", day, night)` and the
  matching background call. The system then switches the colours when dark mode changes, without
  the app.
- Before API 31, colours resolve once, for the current mode, when the notification is posted.
- Label colours (`primary`, `secondary`, `tertiary`) use the notification text colours of the
  Material 3 notification template. Tints use the same day and night pairs as the Glance renderer.
  `theme.*` colours come from the payload's palette.
- Text without a colour uses `TextAppearance.Compat.Notification`, so it follows the system
  notification style, including on skins like One UI.

**Limits.** The system clips the view, and the renderer does not measure it. The docs state the
limits:

- Collapsed custom content gets about **48 dp** in height (Android 12 and later, inside the
  decoration).
- Expanded content gets about **252 dp**.
- Android 12 and later always draws the decoration around the custom view: the app icon, the app
  name, the time and the expand chevron. An app cannot remove them, and that is intended.
- `RemoteViews` have a binder size limit of about 1 MB across bitmaps. For each image, the
  renderer:
  - decodes it with `inSampleSize` to at most twice the requested size in pixels (capped at 512 px
    on the long side);
  - drops it if the download exceeds 5 MB or takes longer than 8 seconds.
    A missing image draws nothing, and the notification still posts.
- Image loads run on a worker thread. A scheduled notification's alarm receiver keeps the process
  alive with `goAsync()` until the notification is posted.

**Actions and taps.** Actions and Reply stay the standard notification's buttons, shown below the
custom view. A tap anywhere opens the content's route (`setContentIntent`), with the same
install-token check as other notifications.

**Push (FCM).** When a data message carries `flyck.view`, it can post with the same builder. See
Push.

## iOS: Notification Content Extension

- **One prebuilt extension: `FlyckNotificationViews`.** `flyck setup` creates it when the app has
  at least one notification with `expanded`. It uses the same pbxproj writer and App Group
  plumbing as `FlyckWidgets`, and the extension point is
  `com.apple.usernotifications.content-extension`. Setup rewrites two files on every run:
  - **`FlyckLayoutRenderer.swift`**: the layout decoder, colours and `FlyckNodeView`, which now
    has an `image` case. It is the same file the widget extension gets. The widget renderer was
    split into `FlyckLayoutRenderer.swift` (shared) and `FlyckWidgetRenderer.swift` (the timeline
    provider and widget view), so both extensions compile the same source instead of copies.
  - **`NotificationViewController.swift`**: a `UIViewController` conforming to
    `UNNotificationContentExtension`. `didReceive(_:)` reads `userInfo["flyck.view"]`. A payload
    too large for a push can be stored in the App Group under `flyck.notification.<id>`, and the
    controller falls back to that. It decodes the layout and hosts `FlyckNodeView` in a
    `UIHostingController`. It then sets `preferredContentSize` from the hosting controller's fitted
    size, capped at the screen height.
- **Categories.** `UNNotificationExtensionCategory` in the extension's Info.plist lists
  `flyck.view.<id>` for each id with an `expanded` view. A notification posted by `notify` with a
  view sets `categoryIdentifier` to that name.
  - The category's actions are those of the most recent `notify` for that id. A category's
    actions are fixed per identifier, while a content extension's categories are fixed at build
    time.
  - Notifications without a view keep the existing action-named categories.
- **`UNNotificationExtensionDefaultContentHidden` is `true`.** The view replaces the title and
  body. On Android, the custom big content view also replaces the text and keeps the system
  header. `UNNotificationExtensionUserInteractionEnabled` is `false`, so a tap opens the
  notification's route as usual.
- **What stays the system's.** The banner, the Lock Screen and Notification Center rows, grouping
  and the action buttons are always the system's. iOS has no API to style them. The custom view
  appears only when the user long-presses (or pulls down on) the notification. The docs state
  this plainly.
- **Images.** `http(s)` URLs load inside the extension. `file://` URLs must point into the App
  Group container, because the extension cannot read the app's sandbox. URLs inside the app bundle
  also work, since the extension lives inside it.

## The shared layout format

The format is still layout version 1 of [the widget format](./react-widgets-design.md#the-layout-format-version-1),
with one additive node:

| Node    | Fields                                                                                      |
| ------- | ------------------------------------------------------------------------------------------- |
| `image` | `src` (URL string), `width?`, `height?` (points/dp), `round?`, `fit?` (`"fill"` \| `"fit"`) |

The widget renderers skip `image`, as they skip any unknown node. `Image` is therefore exported
from the notification entry only, until widgets draw images too, which needs a different loading
story: no network in a widget's timeline.

A notification's payload is:

```json
{
  "v": 1,
  "id": "photo-message",
  "expanded": { "type": "vstack", "spacing": 6, "children": [ … ] },
  "collapsed": { … },
  "palette": { "theme.primary": { "light": "#4f46e5", "dark": "#818cf8" } }
}
```

Unknown nodes are skipped, and a newer `v` falls back to the standard content: on Android the
notification posts without a custom view, and on iOS the default content shows. The TypeScript
types in `layout.ts` (`ImageNode`) and `notification/payload.ts` are the source of truth.

## Push

A server-sent push names a registered notification and its data:

```json
{
  "aps": {
    "alert": { "title": "Maya", "body": "Photo" },
    "mutable-content": 1,
    "category": "flyck.view.photo-message"
  },
  "flyck": { "id": "photo-message", "data": { "chatId": "c1", "from": "Maya", "photo": "https://…" } }
}
```

The layout comes from the app's React code, so the open question is who renders it when the app is
not running.

1. **The server sends the rendered view (works now).** A server running the same notification
   file renders the view with `renderNotificationView(Notification, data)` from
   `@flyck/notifications/notification`. This is pure TypeScript with no native code, and the
   stand-alone rule is what makes it possible. The server puts the JSON in `flyck.view`, beside a
   standard `aps.alert`, with `category: "flyck.view.<id>"`.
   - On iOS the content extension draws `flyck.view` with no app code running.
   - On Android, an FCM data message carrying `title`, `body` and `flyck.view` is posted by
     `FlyckMessagingService` through the same builder. A notification message is drawn by the
     system while the app is in the background, so a custom view needs a data message.
   - Taps need `url`, which the server builds the same way.
2. **The app renders from `{ id, data }` (designed).** A Notification Service Extension cannot run
   the app's JavaScript. Rendering in the extension would mean shipping a JS runtime into a process
   with a 24 MB memory limit, which the widget design rejected for the same reason. Instead:
   - on Android, `FlyckMessagingService` could wake the app's JS (a headless task) to render the
     view and post it, at the cost of a cold start per push;
   - on iOS, the service extension can only post what the payload holds.
     So (1) is the recommended path, and (2) is limited to Android with a cold-start cost.
3. **The conversation change's service extension.** If the conversation work adds a Notification
   Service Extension (for communication notifications), that extension is where a push's `flyck.id`
   would be checked against the registered categories, and where images could be downloaded into
   attachments ahead of time. This note leaves that to the follow-up and to that PR.

This change implements the local path end to end, plus `renderNotificationView` and the `flyck.view`
key that both native renderers read. Server-side helpers and FCM data-message posting are the next
step.

## Prior art

| Library / API                                                                             | What it does                                                        | Borrowed / avoided                                                                 |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Android `DecoratedCustomViewStyle`                                                        | Custom content inside the system decoration                         | The only supported way on 12+; full custom views without decoration are deprecated |
| iOS `UNNotificationContentExtension`                                                      | A view controller for the expanded notification, chosen by category | One prebuilt extension for every id, as with widgets                               |
| [Notifee](https://notifee.app/react-native/docs/android/styles)                           | Big picture, inbox and messaging styles; no custom JSX views        | Styles stay in `content`; custom views are separate and opt-in                     |
| [react-native-android-widget](https://saleksovski.github.io/react-native-android-widget/) | JSX to `RemoteViews` through a headless task                        | The mapping idea; we render JSX to JSON in the app, so no headless JS at post time |
| [Voltra](https://www.use-voltra.dev/)                                                     | JSX to JSON, native renderers, server rendering for pushes          | Server-side rendering as the push story                                            |

## Open questions

- **One extension writer for both iOS extensions.** Message notifications pushed remotely need a
  Notification Service Extension (`INSendMessageIntent`, `content.updating(from:)`), which #62
  leaves for later. When it lands it should be scaffolded with the same `extensionTarget` writer
  that adds `FlyckWidgets` and `FlyckNotificationViews` (in `@flyck/activity`'s CLI today). It can
  also set `categoryIdentifier = "flyck.view.<id>"` from a push's `flyck.id`, so a server need not
  know the category name. Should the writer move to `flyck/cli-kit` so `@flyck/notifications` can
  own both notification extensions?

- **A neutral layout package.** The layout types, `renderLayout` and the Swift renderer live in
  `@flyck/activity`, so notification files need `@flyck/activity` installed. A small
  `@flyck/layout` package would remove that dependency. Is it worth another package?
- **Per-link taps on Android.** `RemoteViews` support a different `PendingIntent` per view. iOS
  content extensions cannot open arbitrary URLs, so `Link` is left out for now.
- **Interactive content extensions.** iOS can make the custom view interactive
  (`UNNotificationExtensionUserInteractionEnabled`). Buttons in the view would need a callback
  story, the same open question as interactive widgets.
- **Collapsed views.** A collapsed custom view on Android replaces the system's title and body row
  that skins style. Should `collapsed` exist at all, or is the system row always better?
- **Images in pushes.** Should a push with a `photo` download it into an attachment (iOS service
  extension, Android worker), so the image shows in the collapsed row too?
- **Category actions per id on iOS.** The last `notify` sets the actions for all notifications of
  an id. Should actions be declared statically in the file instead, so setup can register them?

## Sources

- Android: [Create a custom notification layout](https://developer.android.com/develop/ui/views/notifications/custom-notification),
  [`NotificationCompat.DecoratedCustomViewStyle`](https://developer.android.com/reference/androidx/core/app/NotificationCompat.DecoratedCustomViewStyle),
  [`RemoteViews`](https://developer.android.com/reference/android/widget/RemoteViews),
  [Android 12 behaviour changes: custom notifications](https://developer.android.com/about/versions/12/behavior-changes-12#custom-notifications).
- Apple: [`UNNotificationContentExtension`](https://developer.apple.com/documentation/usernotificationsui/unnotificationcontentextension),
  [Customizing the appearance of notifications](https://developer.apple.com/documentation/usernotificationsui/customizing-the-appearance-of-notifications),
  [Modifying content in newly delivered notifications](https://developer.apple.com/documentation/usernotifications/modifying-content-in-newly-delivered-notifications).
- [Home-screen widgets in React](./react-widgets-design.md).
