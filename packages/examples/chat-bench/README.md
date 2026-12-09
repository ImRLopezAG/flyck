# chat-bench

A messenger-style conversation of 10,000 messages, built to stress a native list: exact row heights, older pages loaded as you scroll up, and one incoming message every second.

The benchmark's rules and the problems it exposes come from [magrinj/rn-vs-exact-chat](https://github.com/magrinj/rn-vs-exact-chat), which compares the same chat app on React Native, Exact and Nitro UI. This app is not a port of it: its code, messages and artwork are written for flyck.

## Run it

From the repository root, `bun install` and `bun run build`. Then, from this folder:

```bash
bun run ios -- --device <simulator UDID>
bun run android -- --device emulator-5554
bunx nitro-ui test --platform ios      # device tests (__tests__/*.harness.tsx)
bun run test                           # unit tests (test/)
```

`chatbench://chats/maya` opens the conversation directly.

## Routes

| Route              | Screen                                                                                                                 |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `/`                | Chats: the one conversation, with its last message.                                                                    |
| `/chats/$chatId`   | The conversation, with its own messenger header, and the composer above the keyboard (`keyboard: { avoid: "inset" }`). |
| `/contact/$chatId` | Contact info, a sheet opened from the conversation's header.                                                           |

## The benchmark's rules

- **Messages are runtime data.** `scripts/generate-messages.ts` writes the conversation on install as one JSON string (`src/generated/messages.ts`, not committed). The app parses it on the phone the first time the conversation is needed. Nothing computed from the messages is built in.
- **Prepare only what is shown.** Launch prepares the newest 200 rows. Older rows are prepared a page (300 rows) at a time as the reader scrolls up, and the list holds at most 900 rows. An arrival never touches the history.
- **One incoming message per second.** The k-th incoming message replays the k-th text written by the contact in the file, dated now. The list follows it only when the reader is at the bottom.
- **Paging ahead.** The next page is requested while the reader is still at least five screens from the edge of what is loaded.
- **Days.** The file's days are shifted so its last day is yesterday, with one separator per day. Times are read as written.

## How it's built

- `src/chat/engine.ts` turns messages into list rows, with exact heights, and owns the paging window. It is plain TypeScript with unit tests.
- `src/chat/controller.ts` connects the engine to flyck's `List` (from `@flyck/ui`): data source, bottom anchor, paging, and whether the reader is at the bottom.
- `Modules/TextMetrics` is an app-local native module that measures text the way `<Text>` lays it out (UILabel on iOS, TextView on Android). Neither flyck nor NitroUI measures text from JavaScript, and exact row heights need text heights before rows are shown.
- `List` is flyck's temporary replacement for NitroUI's `List`. See the List page in the docs.

## Data and artwork

- `scripts/generate-messages.ts`: a seeded generator. 10,000 messages in English, about 79% text, 12% photos and 9% voice notes, from March to August 2025, with no messages between midnight and 7am.
- `scripts/generate-assets.ts`: draws the 12 landscape photos, the wallpaper, the waveforms and the bubble tails, and writes the icons. Its output is committed in `public/`.
- The bar icons are [Lucide](https://lucide.dev) icons (ISC license, in `public/icons/LICENSE`).
