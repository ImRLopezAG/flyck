import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/ImagePicker";

/** Which kinds of media the picker offers. */
export type PickerMedia = "images" | "videos" | "all";

/** What a picked item is. */
export type PickedMediaType = "image" | "video";

/** A picked item, copied to a temporary file in the app's cache. */
export interface PickedMedia {
  /** A `file://` URL of a temporary file. The system can clear it, so copy it to keep it. */
  uri: string;
  type: PickedMediaType;
  /** Pixel size, or 0 when it could not be read. */
  width: number;
  height: number;
  mimeType: string;
  fileName: string;
}

export interface NativePickOptions {
  media: PickerMedia;
  /** The most items to pick; 1 or more. */
  limit: number;
  /** JPEG quality from 0 to 1 for images the picker re-encodes; 1 keeps the original file. */
  quality: number;
}

/**
 * The system photo picker: `PHPickerViewController` on iOS and the Android Photo Picker, which run
 * outside the app and need no photo permission.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridImagePicker" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridImagePicker" },
})
export declare class ImagePicker extends HybridObject {
  public constructor();
  /** Resolves to the picked items, or an empty list when the user cancels. */
  pick(options: NativePickOptions): Promise<PickedMedia[]>;
}
