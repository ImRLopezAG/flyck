import { review } from "flyck/device";
import { getPreferences, setPreference } from "../../../../../lib/preferences";

/** How many messages the user sends before the app asks once for a review. */
export const REVIEW_AFTER_SENDS = 10;

/**
 * Counts a sent message, and on the tenth asks the system for a review prompt, once: the system
 * decides whether it shows (StoreKit on iOS, Play In-App Review on Android).
 */
export function countSend() {
  const { sentCount, reviewAsked } = getPreferences();
  setPreference("sentCount", sentCount + 1);
  if (reviewAsked || sentCount + 1 < REVIEW_AFTER_SENDS) return false;
  setPreference("reviewAsked", true);
  void review.request().catch(() => {});
  return true;
}
