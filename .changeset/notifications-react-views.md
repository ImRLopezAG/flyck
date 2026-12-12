---
"@flyck/notifications": minor
---

Notifications declared in React. A `*.notification.tsx` file under the routes folder exports `Notification = createNotification("<id>")({ validateData, content, expanded?, collapsed? })` from the new `@flyck/notifications/notification` entry. `content` builds the standard notification from the data (title, body, a route-typed tap target, channel, badge, actions and Reply), so the default stays the system's own look.

- `notify({ from, data, id?, trigger? })` and `getNotification(id).show(data, options?)` show it by id, typed by the generated `notifications.gen.ts`: a wrong id or data shape is a type error. The plugin serves the registry, scaffolds empty files while the dev server runs, and fails the build when a notification file reaches a route file or the router.
- `expanded` is an optional custom view made of the widget primitives plus a new `Image` (`src`, `size`/`width`/`height`, `round`, `fit`). `notify` renders it to the widgets' layout JSON. Android draws it as `RemoteViews` inside `DecoratedCustomViewStyle` (`setCustomBigContentView`; `collapsed` sets `setCustomContentView`), with images loaded off the main thread and theme colours that switch with dark mode. iOS draws it in the Notification Content Extension `@flyck/activity`'s setup adds, under the category `flyck.view.<id>`.
- `flyck setup` copies the RemoteViews layouts (`res/layout/flyck_nv_*.xml`) into the Android app.
- `renderNotificationView(Notification, data)` renders a view on a server; a push carrying it under `flyck.view` is drawn by the content extension on iOS, and an FCM data message with `title` and `flyck.view` is posted with it on Android.
- `@flyck/activity` is now an optional peer dependency, needed by notification files.
