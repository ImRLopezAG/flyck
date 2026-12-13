/** Nitro UI Image's `resizeMode`. */
export type ResizeMode = "cover" | "contain" | "center" | "stretch";

/**
 * How an image fills its view, as CSS `object-fit`:
 * - `cover`: fill the view, keeping the aspect ratio, cropping what overflows.
 * - `contain`: show the whole image, keeping the aspect ratio, leaving the rest empty.
 * - `fill`: stretch to the view, changing the aspect ratio.
 * - `none`: the image's own size, centered.
 * - `scale-down`: `none` when the image is smaller than the view, otherwise `contain`.
 */
export type ContentFit = "cover" | "contain" | "fill" | "none" | "scale-down";

export const CONTENT_FITS: readonly ContentFit[] = ["cover", "contain", "fill", "none", "scale-down"];

export interface Size {
  width: number;
  height: number;
}

/**
 * The Nitro UI resize mode for a `contentFit`. `scale-down` needs the image's pixel size and the
 * view's size in points; until both are known it scales down like `contain`.
 */
export function resizeModeFor(fit: ContentFit, image?: Size, view?: Size): ResizeMode {
  switch (fit) {
    case "cover":
      return "cover";
    case "contain":
      return "contain";
    case "fill":
      return "stretch";
    case "none":
      return "center";
    case "scale-down": {
      if (image === undefined || view === undefined || image.width <= 0 || view.width <= 0) return "contain";
      return image.width <= view.width && image.height <= view.height ? "center" : "contain";
    }
    default:
      throw new RangeError(`flyck: contentFit must be one of ${CONTENT_FITS.join(", ")}, not ${JSON.stringify(fit)}.`);
  }
}
