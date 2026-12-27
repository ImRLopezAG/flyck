# @flyck/notifications

## 0.0.1-alpha.1

### Patch Changes

- 9750882: Keep Android background work alive across Activity teardown on the patched runtime, and test foreground notification decisions through `@flyck/notifications/testing`.

  Pass `{ idempotencyKey }` to `outbox.enqueue` to coalesce matching pending writes across restarts. Send `context.meta.offlineMutationId` to a server that deduplicates retries after a lost acknowledgement.

- 3ffedb5: A `*.notification.tsx` view's `<Image src>` takes a base64 `data:` URL, and the new `notificationImage(image)` turns a bundled image (`import avatar from "./maya.png"`) into one, as conversation avatars are sent. A notification view can now show the app's own avatars instead of web URLs.
- 9a854ee: One failing or hung notification action no longer blocks every later action until restart.
- 5855a1d: Add message notifications. A `conversation` on `schedule` shows the notification the way a messaging app's does. On Android it's a `MessagingStyle` notification with each sender's name and picture, backed by a long-lived conversation shortcut, so it's listed under Conversations in the shade. On iOS it's a communication notification built from a donated `INSendMessageIntent`, threaded per chat. Each new message is added to the chat's notification. After a reply's `onAction` returns, the notification shows the reply as the user's message, which ends Android's reply spinner. `clearConversation(id)` removes a chat's notifications when it opens. Foreground handlers and `onAction` get the `conversationId`. FCM data messages with a `conversation` key show as conversations. The plugin's new `ios.communicationNotifications` option writes the Communication Notifications entitlement and `NSUserActivityTypes`.
- 2912afe: Notifications declared in React. A `*.notification.tsx` file under the routes folder exports `Notification = createNotification("<id>")({ validateData, content, expanded?, collapsed? })` from the new `@flyck/notifications/notification` entry. `content` builds the standard notification from the data (title, body, a route-typed tap target, channel, badge, actions and Reply), so the default stays the system's own look.

  - `notify({ from, data, id?, trigger? })` and `getNotification(id).show(data, options?)` show it by id, typed by the generated `notifications.gen.ts`: a wrong id or data shape is a type error. The plugin serves the registry, scaffolds empty files while the dev server runs, and fails the build when a notification file reaches a route file or the router.
  - `expanded` is an optional custom view made of the widget primitives plus a new `Image` (`src`, `size`/`width`/`height`, `round`, `fit`). `notify` renders it to the widgets' layout JSON. Android draws it as `RemoteViews` inside `DecoratedCustomViewStyle` (`setCustomBigContentView`; `collapsed` sets `setCustomContentView`), with images loaded off the main thread and theme colours that switch with dark mode. iOS draws it in the Notification Content Extension `@flyck/activity`'s setup adds, under the category `flyck.view.<id>`.
  - `flyck setup` copies the RemoteViews layouts (`res/layout/flyck_nv_*.xml`) into the Android app.
  - `renderNotificationView(Notification, data)` renders a view on a server; a push carrying it under `flyck.view` is drawn by the content extension on iOS, and an FCM data message with `title` and `flyck.view` is posted with it on Android.
  - `@flyck/activity` is now an optional peer dependency, needed by notification files.

- 96fa0cf: On iOS, a push token that changes while `onTokenChange` is fetching the current one is delivered once.
- 2b36556: `onTokenChange` now first reports the current push token, so a token refreshed at launch before JS subscribed is not lost.
- 0e4bdd4: Native listeners no longer outlive the JavaScript runtime that registered them. After a reload in development or a runtime restart, the app state, incoming URL, accessibility, network, screen capture, foreground notification, response, push token, Live Activity, transfer, background task, silent push, incoming share, connectivity, location and clipboard listeners used to keep calling the closed runtime, which logged "the underlying `Dispatcher` has already been destroyed" for each event. Purchases also kept requerying Play every 30 seconds for each closed runtime. Each listener is now removed when its runtime closes: through Nitro UI's runtime resources on Android (`RuntimeListeners`), and when the runtime releases the Hybrid object on iOS.
- Updated dependencies [e913871]
- Updated dependencies [d89203d]
- Updated dependencies [cc3b0e2]
- Updated dependencies [5909e84]
- Updated dependencies [b4497c2]
- Updated dependencies [b36e203]
- Updated dependencies [bc4f34f]
- Updated dependencies [c1ed34a]
- Updated dependencies [9750882]
- Updated dependencies [421ac2d]
- Updated dependencies [a981d1a]
- Updated dependencies [fcf07d1]
- Updated dependencies [fd53a59]
- Updated dependencies [9a5f0bc]
- Updated dependencies [82c43f1]
- Updated dependencies [8205d83]
- Updated dependencies [0bb88f4]
- Updated dependencies [279b1fb]
- Updated dependencies [cc30e0e]
- Updated dependencies [8ae65e6]
- Updated dependencies [8fe78ad]
- Updated dependencies [e0c2269]
- Updated dependencies [a981d1a]
- Updated dependencies [93c021f]
- Updated dependencies [d3faf06]
- Updated dependencies [27bb1f4]
- Updated dependencies [fca3ae1]
- Updated dependencies [f5ef71d]
- Updated dependencies [19a5b1e]
- Updated dependencies [f9abbd7]
- Updated dependencies [73d079d]
- Updated dependencies [ea1ddc4]
- Updated dependencies [ccb84fe]
- Updated dependencies [3ffedb5]
- Updated dependencies [16c8317]
- Updated dependencies [0bd5c4e]
- Updated dependencies [40aa498]
- Updated dependencies [c30a58f]
- Updated dependencies [a981d1a]
- Updated dependencies [8f5242d]
- Updated dependencies [e6c2c64]
- Updated dependencies [cd72b0c]
- Updated dependencies [c03b5b8]
- Updated dependencies [2ec6af8]
- Updated dependencies [c3d7879]
- Updated dependencies [84b9c2a]
- Updated dependencies [8b4d3c1]
- Updated dependencies [0e4bdd4]
- Updated dependencies [ce8fee0]
- Updated dependencies [14e5d2d]
- Updated dependencies [71980e6]
- Updated dependencies [4984930]
- Updated dependencies [a0ee8ed]
- Updated dependencies [db821eb]
- Updated dependencies [e7c29a4]
- Updated dependencies [ab720d2]
- Updated dependencies [20bd523]
  - @flyck/activity@0.0.1-alpha.1
  - flyck@0.0.1-alpha.1
  - @flyck/testing@0.0.1-alpha.1

## 0.0.1-alpha.0

### Patch Changes

- Updated dependencies
  - flyck@0.0.1-alpha.0
  - @flyck/testing@0.0.1-alpha.0
