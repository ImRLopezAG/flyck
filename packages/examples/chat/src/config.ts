/**
 * The development server from `bun run server`. The iOS simulator shares the Mac's localhost; on
 * the Android emulator run `adb reverse tcp:8787 tcp:8787` so the same URL reaches it.
 */
export const API_URL = "http://localhost:8787";
export const CLIENT_ID = "chat-example";
/** The domain share links and web links answer to. The example declares no associated domain natively. */
export const WEB_ORIGIN = "https://chat.example.com";
