import { loadDevice, type DeviceModule } from "./native";

/** Which kinds of media the picker offers. */
export type PickerMedia = "images" | "videos" | "all";

/** A picked item, copied to a temporary file in the app's cache. */
export interface PickedMedia {
  /** A `file://` URL of a temporary file. The system can clear it, so copy it to keep it. */
  uri: string;
  type: "image" | "video";
  /** Pixel size, or 0 when it could not be read. */
  width: number;
  height: number;
  mimeType: string;
  fileName: string;
}

export interface PickOptions {
  /**
   * What to offer.
   * @defaultValue "images"
   */
  media?: PickerMedia;
  /**
   * The most items to pick. The system picker may cap it lower.
   * @defaultValue 1
   */
  limit?: number;
  /**
   * JPEG quality from 0 to 1 for images, which re-encodes them; 1 keeps the original.
   * @defaultValue 1
   */
  quality?: number;
}

interface NativeImagePicker {
  pick(options: { media: PickerMedia; limit: number; quality: number }): Promise<PickedMedia[]>;
}

const module: DeviceModule = { pkg: "@flyck/device/image-picker", name: "imagepicker.ImagePicker" };

/** Whether a picker is open now; the system shows one at a time. */
let picking = false;

/** The system photo picker: PHPicker on iOS and the Photo Picker on Android. It needs no permission. */
export const imagePicker = {
  /**
   * Resolves to the picked items in order, or to an empty list when the user cancels. Rejects
   * while another pick is still open.
   */
  async pick(options: PickOptions = {}): Promise<PickedMedia[]> {
    const { media = "images", limit = 1, quality = 1 } = options;
    if (!Number.isInteger(limit) || limit < 1) {
      throw new RangeError(`flyck: imagePicker.pick needs a whole \`limit\` of at least 1, not ${limit}.`);
    }
    if (!(quality >= 0 && quality <= 1)) {
      throw new RangeError(`flyck: imagePicker.pick needs a \`quality\` from 0 to 1, not ${quality}.`);
    }
    if (picking) throw new Error("flyck: imagePicker.pick was called while the picker is already open.");
    const native = loadDevice<NativeImagePicker>(module);
    picking = true;
    try {
      return await native.pick({ media, limit, quality });
    } finally {
      picking = false;
    }
  },
};
