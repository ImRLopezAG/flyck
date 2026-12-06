/**
 * The development server from `bun run server`. The iOS simulator shares the Mac's localhost; on
 * the Android emulator run `adb reverse tcp:8793 tcp:8793` so the same URL reaches it.
 */
export const API_URL = "http://localhost:8793";
