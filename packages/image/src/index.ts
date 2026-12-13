import { CachedImage } from "./Image";
import {
  clearDiskCache,
  clearMemoryCache,
  getCachePath,
  getMemoryCacheStats,
  prefetch,
  setMemoryCacheLimit,
  setMemoryCacheSize,
} from "./cache";

/**
 * An image with a disk and memory cache, placeholders and `contentFit`, on Nitro UI's `Image` view.
 *
 * ```tsx
 * import { Image } from "@flyck/image";
 *
 * <Image
 *   source="https://example.com/photo.jpg"
 *   placeholder={{ blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj" }}
 *   contentFit="cover"
 *   layout={{ width: 200, height: 200 }}
 * />;
 *
 * await Image.prefetch(["https://example.com/next.jpg"]);
 * ```
 */
export const Image = Object.assign(CachedImage, {
  prefetch,
  clearMemoryCache,
  clearDiskCache,
  getCachePath,
  setMemoryCacheSize,
  setMemoryCacheLimit,
  getMemoryCacheStats,
});

export {
  clearDiskCache,
  clearMemoryCache,
  decodedBytes,
  getCachePath,
  getMemoryCacheStats,
  prefetch,
  setImageCacheNative,
  setMemoryCacheLimit,
  setMemoryCacheSize,
} from "./cache";
export type { CachePolicy, ImageInfo, ImageSource, RemoteSource, TargetSize } from "./cache";
export { CONTENT_FITS, resizeModeFor } from "./contentFit";
export type { ContentFit } from "./contentFit";
export type { ImageErrorEvent, ImageLoadEvent, ImageProps } from "./Image";
export type { HashPlaceholder } from "./placeholder";
