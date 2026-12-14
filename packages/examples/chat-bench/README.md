# chat-bench

A messenger-style conversation of 10,000 messages, built to stress a native list: exact row heights, older pages loaded as you scroll up, and one incoming message every second.

The benchmark's rules and the problems it exposes come from [magrinj/rn-vs-exact-chat](https://github.com/magrinj/rn-vs-exact-chat), which compares the same chat app on React Native, Exact and Nitro UI. This app is not a port of it: its code, messages and artwork are written for flyck.

## Run it

From the repository root, `bun install` and `bun run build`. Then, from this folder:

```bash
bun run ios -- --device <simulator UDID>
bun run android -- --device emulator-5554
bun run test:ios                       # device tests (__tests__/**/*.harness.ts[x]); or test:android
bun run test                           # unit tests (test/)
```

`chatbench://chats/maya` opens the conversation directly.

## Native Studio

Open **You → Settings → Developer → Native Studio** after signing in. The [editable examples](src/experiences/README.md) include a contact form, a streaming assistant and a native component library.

## Device tests

`__tests__/*.harness.ts[x]` checks the app. `__tests__/lab/*.harness.tsx` is the framework's own device suite: tabs, stacks, sheets, slots, glass bars, swipe actions, forms, auth adapters, telemetry, intl, notifications, permissions, env, flags, accessibility and more. Most lab tests build their own route trees; `__tests__/lab/fixtures` holds the shared ones. Settings › Developer › Lab (`src/app/settings/lab`) holds the routes that must be real file routes, such as the platform-only `ios-only.ios.tsx`.

`nitro-ui test` starts the processes under `harness.servers` in `app.json` after installing the app: the local OIDC provider (`scripts/auth-oidc.mjs`, port 8099) and Better Auth server (`scripts/auth-better.mjs`, port 8100) for `lab/auth-adapters`, `scripts/grant-permissions.ts` (port 8097), which grants the microphone to the new install on booted simulators and connected Android devices so the voice tests pass on a fresh install, and `scripts/updates-server.ts` (port 8123), the signed OTA update server for `__tests__/updates.harness.ts`. The OIDC provider approves every sign-in as `alice` without a page.

The test build shares the app id, so it replaces the dev app: run `nitro-ui ios --device <udid>` / `nitro-ui android --device <serial>` (and `adb reverse tcp:8081 tcp:8081`) afterwards. On the iOS Simulator, allow the Simulator under macOS Privacy & Security › Microphone, or voice recording fails with "the microphone did not start". A Bluetooth headset as the Mac's default input (16 kHz hands-free) fails the same way; pick the built-in microphone.

`grant-permissions.ts` also turns off Chrome's first-run screens on Android, which would otherwise replace the auth tests' Custom Tab on a fresh emulator. It leaves a simulator that already holds the microphone grant alone: changing a grant kills the running app, including another run's app under test. iOS has no command that grants notifications, so on a new simulator accept the app's notification prompt once (the grant survives reinstalls), or the notification tests fail with "Source is not authorized". Run the emulator with `-no-audio` (as a headless emulator is), since one with host audio can hang in the voice tests.

While `bun run start` runs, the workspace packages (`@flyck/ui` and the rest) are compiled from their `src`, so editing one reloads the app and rebuilding its `dist` needs no restart. Only a change to a package's bundler plugin needs a restart.

## Routes

`/` redirects to `/chats`. The tabs (`src/app/_tabs`) are Chats, Updates, Communities, Calls and You.

| Route                                            | Screen                                                                                                                            |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `/chats`                                         | The chat list, inside the Lists drawer (`_tabs/chats/_lists.tsx`), with Archived at `/chats/archived`.                            |
| `/chats/$chatId`                                 | The conversation, with its own messenger header, and the composer above the keyboard (`keyboard: { avoid: "inset" }`).            |
| `/contact/$chatId`                               | Contact info, a sheet opened from the conversation's header.                                                                      |
| `/attach/$chatId`                                | The attach sheet.                                                                                                                 |
| `/updates`                                       | Status updates (from a `flyck/store` store, `src/app/modules/store/updates.ts`) and channels; `/story/$id` plays one full screen. |
| `/communities`                                   | Communities, each a section of its groups.                                                                                        |
| `/calls`                                         | The call log, with a call screen, New call, Schedule and Keypad.                                                                  |
| `/you`                                           | The profile, with Edit, Accounts (`/accounts`) and Usernames (`/usernames`).                                                      |
| `/settings`                                      | Settings, a modal with its own stack, opened from the You tab's bar.                                                              |
| `/sign-in`, `/new-chat`, `/premium`, `/share-to` | Sign-in, starting a chat, the Premium sheet and "Share to…" for content other apps share.                                         |

## Sign-in and the app lock

`@flyck/auth` guards every screen but `/sign-in` (`src/app/modules/helpers/guard.ts`). The local provider (`src/lib/session.ts`) needs no server: any phone number and any 6-digit code sign in, and the session is kept in the secure store. Settings › Account signs out; Settings › Privacy › App lock asks for Face ID, Touch ID or a fingerprint when the app comes back after 15 seconds away. Device harnesses start signed in as a test user (`startTestSession()` in `__tests__/app.ts`).

## Saved state and the outbox

`@flyck/db` keeps what the user changes in a local Turso database (`src/lib/database.ts`, migrated on open): the chats' pinned, archived, favorite and unread flags, the messages they send with their status, the settings and the profile (`src/lib/persist.ts`). The root route waits for it, so a relaunch opens where the user left off. The generated conversation is never stored.

Sending writes the message as pending and queues it in `@flyck/db`'s outbox (`src/app/_tabs/chats/modules/store/outbox.ts`), on flyck's paused-mutation queue: offline, it waits, also across a restart, and goes out in order when the network returns. The bubble shows a clock while pending, grey ticks once sent and accent ticks once read (with read receipts on). The server is simulated on the phone (`src/app/_tabs/chats/modules/helpers/mock-server.ts`); it refuses a message starting with `/fail`, which shows the red failed mark.

## Settings, languages and feature flags

Every Settings page is wired to a stored preference with a native control: theme, chat wallpaper and the messages' font size (a new size re-measures the conversation), read receipts, secure screens, the app lock, notification toggles, storage used by the local database, the app language and the feature flags. `@flyck/i18n` translates every UI string into Spanish (`src/lib/locales/es.po`); the generated message bodies stay as written. Settings › Language switches the app's language at once, as the OS per-app language. `@flyck/flags` declares `premium`, `stickers` and the `chat-list-density` experiment in `src/lib/flags.ts`; Settings › Developer › Feature flags sets local values, which the local provider answers with.

## Photos and videos

The attach sheet's Camera and Photo & video library rows and the composer's camera button open the system photo picker (`@flyck/device/image-picker`; it picks from the library, as the system picker has no capture). Each photo or video shows at once with an upload bar, uploads through `@flyck/tasks`' `finishInBackground` (a simulated transfer: the app has no server), shows its progress in a Live Activity (iOS, with a widget extension) or a Live Update notification (Android, `@flyck/activity`), and then goes out through the outbox. You › Profile › Edit photo picks the profile picture. Shares from other apps upload their photos and videos the same way.

## Notifications, search and the rest

- **Notifications** (`@flyck/notifications`, `@flyck/permissions`): after sign-in the app explains, then asks for permission. Now and then a message arrives in another chat (simulated: `src/app/_tabs/chats/modules/helpers/incoming-messages.ts`), raising its unread count and showing a notification with a Reply action; the reply goes out through the outbox. The open chat's own notifications stay quiet.
- **System search** (`@flyck/spotlight`): every chat that is not archived is in Spotlight / AppSearch, opening the conversation; sign-out clears it.
- **Usage data** (`@flyck/telemetry`): asked once after sign-in, and in Settings › Privacy; nothing leaves the device without consent.
- **Premium** (`@flyck/purchases`): the sheet lists `premium_monthly` from the store, with buy, restore and manage. `Premium.storekit` is the StoreKit test configuration for Xcode; Android needs a Play test track.
- **Calls**: Call, Schedule (the native date picker, with a reminder notification) and Keypad (a phone field) open their screens.
- Haptics on send and on a long-pressed message, a review request after the tenth message (`@flyck/device/review`), configuration from `@flyck/env` (`.env.example`), `@flyck/devtools`, the splash and the app icon (`public/icon`, from `scripts/render-icons.mjs`), and chat rows that VoiceOver and TalkBack read as one element (flyck's `AccessibleView`).

## The Lists drawer

`src/app/_tabs/chats/_lists.tsx` is a `navigator: "drawer"` layout around the chat list and Archived: All, Unread, Favorites, Groups, the user's own lists (`?list=work`) and Archived, with counts. On an iPad or a wide Android window it docks beside the chats as a sidebar of folders, where a messenger on a tablet shows them. On a phone it opens from the "…" menu's Lists entry or an edge swipe, and on Android also from the menu icon at the start of the top app bar; there it is Material's modal navigation drawer, over the top app bar, the bottom navigation and the status bar, and "…" is the overflow at the end of the bar. It sits inside the Chats tab, and the conversation is outside it, so the conversation's back swipe is never taken by the drawer.

## The conversation

- The native navigation bar: a round back button, the avatar (with its status ring) and name as the title view, which opens contact info, and the video and voice call buttons in one capsule (`group: "calls"`). Android shows the same in its Material top app bar.
- Bubbles follow light and dark palettes (`src/app/_tabs/chats/$chatId/modules/helpers/theme.ts`): white or dark grey incoming, and outgoing tinted from the app's teal. A group's first bubble has a tail; the time and ticks sit inside the bubble, coloured once read.
- Formatting: `*bold*`, `_italic_`, `~strike~`, `` `code` `` and links (`src/app/_tabs/chats/modules/helpers/rich-text.ts`). Formatted messages are drawn by the app module's native `RichText` and measured by `TextMetrics.richSizes`, which build the same attributed string or spans, so their rows keep exact heights. Links open in the in-app browser on iOS and the browser on Android. About one generated text in nine is formatted.
- Photos: rounded, with the time on a scrim, and a round share button beside the bubble that encodes the bundled photo, writes it to the cache folder and opens `@flyck/share`'s share sheet with the file.
- The composer: "+" for the attach sheet, the pill field with the sticker button inside, the camera, and the round accent button: a microphone, and send once there is text (`src/app/_tabs/chats/$chatId/modules/helpers/composer.ts`).

## The benchmark's rules

- **Messages are runtime data.** `scripts/generate-messages.ts` writes the conversation on install as one JSON string (`src/generated/messages.ts`, not committed). The app parses it on the phone the first time the conversation is needed. Nothing computed from the messages is built in.
- **Prepare only what is shown.** Launch prepares the newest 200 rows. Older rows are prepared a page (300 rows) at a time as the reader scrolls up, and the list holds at most 900 rows. An arrival never touches the history.
- **One incoming message per second.** The k-th incoming message replays the k-th text written by the contact in the file, dated now. The list follows it only when the reader is at the bottom.
- **Paging ahead.** The next page is requested while the reader is still at least five screens from the edge of what is loaded.
- **Days.** The file's days are shifted so its last day is yesterday, with one separator per day. Times are read as written.

## How it's built

- `src/app/_tabs/chats/modules/helpers/engine.ts` turns messages into list rows, with exact heights, and owns the paging window. It is plain TypeScript with unit tests.
- `src/app/_tabs/chats/modules/helpers/controller.ts` connects the engine to flyck's `List` (from `@flyck/ui`) in its NitroUI form (`dataSource` and `renderers`): data source, bottom anchor, paging, and whether the reader is at the bottom.
- `Modules/TextMetrics` is an app-local native module that measures text the way `<Text>` lays it out (UILabel on iOS, TextView on Android). Neither flyck nor NitroUI measures text from JavaScript, and exact row heights need text heights before rows are shown.
- flyck's `List` takes FlashList v2 / Legend List props (`data`, `renderItem`, `keyExtractor` and the rest) and still accepts NitroUI's `dataSource` form, which this conversation uses. See the List page in the docs.

## Data and artwork

- `scripts/generate-messages.ts`: a seeded generator. 10,000 messages in English, about 79% text, 12% photos and 9% voice notes, from March to August 2025, with no messages between midnight and 7am.
- `scripts/generate-assets.ts`: draws the 12 landscape photos, the wallpaper, the waveforms and the bubble tails, and writes the icons. Its output is committed in `public/`.
- The bar icons are [Lucide](https://lucide.dev) icons (ISC license, in `public/icons/LICENSE`).
