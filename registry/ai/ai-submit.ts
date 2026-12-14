import type { AttachmentFile } from "./ai-attachment";

export function canSubmit(text: string, files: readonly AttachmentFile[]) {
  return (!!text.trim() || files.length > 0) && files.every((file) => file.status === "ready");
}
