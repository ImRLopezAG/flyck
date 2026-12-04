import type { AnyNitroRouter } from "../router/createRouter";
import { useRouter } from "../router/hooks";
import { windowOf, type WindowInfo } from "./openWindow";

/** The window the component renders in: its id, and whether it is the app's first. */
export function useWindow(): WindowInfo {
  return windowOf(useRouter() as AnyNitroRouter);
}
