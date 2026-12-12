import { LiveActivity, type LiveActivityHandle } from "@flyck/activity";
import { finishInBackground } from "@flyck/tasks";
import type { PickedMedia } from "flyck/device";
import { wallNow } from "./format";
import { sendMedia } from "../store/outbox";
import { insertMessage, type StoredMessage } from "../../../lib/persist";
import { showSent } from "../../../lib/store";

// Sending a photo or video: it is stored as pending, uploaded with @flyck/tasks'
// finishInBackground (so leaving the app does not stop it, for as long as the OS allows), its
// progress shown on the bubble and in a Live Activity (iOS) or Live Update (Android), then the
// message goes through the outbox like a text. The app has no server: the transfer is simulated
// (see mockServer.ts), at a steady rate, in small steps.

export interface UploadProgress {
  /** The stored message's id. */
  id: string;
  /** From 0 to 1, or undefined once it finished or failed. */
  progress: number | undefined;
}

const listeners = new Set<(update: UploadProgress) => void>();

/** Calls `listener` as each upload moves. Returns a function that stops. */
export function onUploadProgress(listener: (update: UploadProgress) => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

const report = (update: UploadProgress) => {
  for (const listener of listeners) listener(update);
};

/** How long the simulated transfer takes per megabyte, and its steps; tests shorten it. */
export const transferSpeed = { msPerMegabyte: 2500, stepMs: 120, minimumMs: 1500 };

/** Uploads one file, reporting progress, until done or `signal` aborts. */
async function transfer(bytes: number, signal: AbortSignal, onProgress: (progress: number) => void) {
  const total = Math.max(transferSpeed.minimumMs, (bytes / 1_048_576) * transferSpeed.msPerMegabyte);
  const started = Date.now();
  for (;;) {
    if (signal.aborted) throw new Error("The upload was stopped.");
    const progress = Math.min(1, (Date.now() - started) / total);
    onProgress(progress);
    if (progress >= 1) return;
    await new Promise<void>((resolve) => setTimeout(resolve, transferSpeed.stepMs));
  }
}

let counter = 0;
const newId = () => `u-${Date.now().toString(36)}-${(counter++).toString(36)}`;

/** The words the Live Activity shows, in the app's language. */
export interface UploadWords {
  title: string;
  photo: string;
  video: string;
}

/**
 * Sends a picked photo or video to a chat: stores it, shows it at once with its progress (through
 * `onShown`, which returns the bubble's row), uploads it, then sends it. Resolves once sent.
 */
export async function uploadMedia(
  chatId: string,
  media: PickedMedia,
  words: UploadWords,
  onShown: (message: StoredMessage) => void,
): Promise<void> {
  const message: StoredMessage = {
    id: newId(),
    chatId,
    kind: media.type === "video" ? "video" : "photo",
    text: "",
    mediaUri: media.uri,
    width: media.width,
    height: media.height,
    createdAt: wallNow(),
    status: "pending",
  };
  // The list previews a video as a photo: its row has no video mark.
  showSent(chatId, { id: message.id, type: "photo", text: "" });
  await insertMessage(message);
  onShown(message);
  let activity: LiveActivityHandle<{ title: string; text: string; progress: number }> | undefined;
  const text = media.type === "video" ? words.video : words.photo;
  try {
    activity = LiveActivity.start("upload", {
      state: { title: words.title, text, progress: 0 },
      url: { to: "/chats/$chatId", params: { chatId } },
    });
  } catch {
    // Live Activities off, or no widget extension to draw one (see FEATURES.md): the bubble shows it.
  }
  let lastPercent = -1;
  try {
    await finishInBackground((signal) =>
      // The picker does not report a size: a photo counts as 1.5 MB and a video as 6 MB.
      transfer(media.type === "video" ? 6_000_000 : 1_500_000, signal, (progress) => {
        report({ id: message.id, progress });
        const percent = Math.round(progress * 100);
        if (percent !== lastPercent) {
          lastPercent = percent;
          activity?.update({ title: words.title, text, progress: percent });
        }
      }),
    );
    report({ id: message.id, progress: undefined });
    await sendMedia(message);
  } catch (error) {
    report({ id: message.id, progress: undefined });
    throw error;
  } finally {
    activity?.end();
  }
}
