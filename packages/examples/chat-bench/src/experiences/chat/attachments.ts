import type { ProviderAttachment } from "./stream";

/** What the system photo picker returns for one item (`flyck/device`'s `PickedMedia`). */
export interface PickedFile {
  uri: string;
  type: "image" | "video";
  width: number;
  height: number;
  mimeType: string;
  fileName: string;
}

/** A picked photo or video as the provider receives it, named when the picker gave no name. */
export function toAttachment(file: PickedFile, index: number): ProviderAttachment {
  const fallback = `${file.type === "video" ? "video" : "photo"}-${index + 1}`;
  const name = file.fileName.trim() === "" ? fallback : file.fileName.trim();
  return {
    uri: file.uri,
    kind: file.type,
    mimeType: file.mimeType === "" ? (file.type === "video" ? "video/mp4" : "image/jpeg") : file.mimeType,
    name,
    width: Math.max(0, file.width),
    height: Math.max(0, file.height),
  };
}

/** How an attachment chip reads to VoiceOver and TalkBack. */
export function attachmentLabel(file: ProviderAttachment): string {
  return `${file.kind === "video" ? "Video" : "Photo"}, ${file.name}`;
}
