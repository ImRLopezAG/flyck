import { isCameraAvailable } from "@flyck/camera";
import { useT } from "@flyck/i18n";
import { toast } from "@flyck/ui";
import { useRouter } from "flyck";
import { useCallback } from "react";

/**
 * Opens the camera screen to take a photo for the chat. A device without a camera, such as the
 * iOS Simulator, says so instead. `replace` swaps the current screen for the camera, as the
 * attach sheet does, so closing the camera returns to the conversation.
 */
export function useOpenCamera(chatId: string, options: { replace?: boolean } = {}): () => void {
  const router = useRouter();
  const t = useT();
  const none = t("This device has no camera");
  const { replace = false } = options;
  return useCallback(() => {
    if (!isCameraAvailable()) {
      toast.error({ title: none });
      return;
    }
    void router.navigate({ to: "/camera/$chatId", params: { chatId }, replace });
  }, [router, chatId, replace, none]);
}
