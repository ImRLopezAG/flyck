import { useT } from "@flyck/i18n";
import { imagePicker } from "flyck/device";
import { toast } from "@flyck/ui";
import { useCallback } from "react";
import { chatFor, sendPicked } from "../../../modules/helpers/conversation";

/**
 * Opens the system photo picker (PHPickerViewController, the Android Photo Picker) for up to
 * five photos and videos, and sends what the user picks to the chat. Resolves with how many.
 */
export function usePickMedia(chatId: string): () => Promise<number> {
  const t = useT();
  const title = t("Sending to Flyck Chat");
  const photo = t("Uploading a photo");
  const video = t("Uploading a video");
  const failed = t("Could not open your photos");
  return useCallback(async () => {
    try {
      const picked = await imagePicker.pick({ media: "all", limit: 5, quality: 0.8 });
      if (picked.length > 0) sendPicked(chatFor(chatId), chatId, picked, { title, photo, video });
      return picked.length;
    } catch (error) {
      toast.error({ title: failed, ...(error instanceof Error ? { description: error.message } : {}) });
      return 0;
    }
  }, [chatId, title, photo, video, failed]);
}
