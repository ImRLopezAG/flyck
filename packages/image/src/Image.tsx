import { useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { Image as NitroImage, View } from "nitro-ui-renderer";
import type { Image as NativeImage, ImageView } from "nitro-ui-renderer/hybrids";
import { entryFor, retain, type CachePolicy, type ImageSource, type TargetSize } from "./cache";
import { resizeModeFor, type ContentFit, type ResizeMode, type Size } from "./contentFit";
import { placeholderImage, type HashPlaceholder } from "./placeholder";

/** What `onLoad` reports: the image's size in pixels. */
export interface ImageLoadEvent {
  width: number;
  height: number;
}

/** What `onError` reports. `status` is the HTTP status for an error response. */
export interface ImageErrorEvent {
  message: string;
  status?: number;
}

type NitroImageProps = ComponentProps<typeof NitroImage>;

export interface ImageProps extends Omit<NitroImageProps, "image" | "resizeMode" | "recyclingKey"> {
  /** An http(s) URL, a `file://` URL, or `{ uri, headers, cacheKey }`. Nothing shows for null or undefined. */
  source: ImageSource | null | undefined;
  /** Shown beneath the image while it loads, and kept when it fails: an image source, `{ blurhash }` or `{ thumbhash }`. */
  placeholder?: ImageSource | HashPlaceholder;
  /** How the image fills the view. Defaults to `cover`. */
  contentFit?: ContentFit;
  /** Where the image may be cached. Defaults to `memory-disk`. */
  cachePolicy?: CachePolicy;
  onLoad?: (event: ImageLoadEvent) => void;
  onError?: (event: ImageErrorEvent) => void;
}

const FILL = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } as const;

function isHash(placeholder: ImageProps["placeholder"]): placeholder is HashPlaceholder {
  return (
    typeof placeholder === "object" && placeholder !== null && ("blurhash" in placeholder || "thumbhash" in placeholder)
  );
}

function sourceId(source: ImageSource | null | undefined): string | undefined {
  if (source === null || source === undefined) return undefined;
  return typeof source === "string" ? source : `${source.cacheKey ?? source.uri}`;
}

/** The view's size in points when its layout fixes both, which bounds the decoded size. */
function fixedSize(layout: unknown): TargetSize | undefined {
  if (typeof layout !== "object" || layout === null) return undefined;
  const { width, height } = layout as { width?: unknown; height?: unknown };
  return typeof width === "number" && typeof height === "number" && width > 0 && height > 0
    ? { width, height }
    : undefined;
}

function errorEvent(error: unknown): ImageErrorEvent {
  const message = error instanceof Error ? error.message : String(error);
  const status = /\bhttp (\d{3}):/.exec(message)?.[1];
  return status === undefined ? { message } : { message, status: Number(status) };
}

/**
 * An image with a disk and memory cache, built on Nitro UI's `Image` view: it decodes at the
 * view's size, off the main thread on iOS. A URL is downloaded once into the app's cache directory
 * and reused across launches; views showing the same image share one download and one decoded
 * copy. A `placeholder` (another image, a BlurHash or a ThumbHash) shows beneath it while it loads.
 */
export function CachedImage(props: ImageProps) {
  const {
    source,
    placeholder,
    contentFit = "cover",
    cachePolicy = "memory-disk",
    onLoad,
    onError,
    decodeSize = "view",
    layout,
    style,
    ...rest
  } = props;
  // The URL, headers and key: a new signed URL or new headers for the same key reuse the entry but
  // retry a failed image with them.
  const sourceKey =
    source === null || source === undefined
      ? ""
      : typeof source === "string"
        ? source
        : JSON.stringify([source.uri, source.headers ?? {}, source.cacheKey]);
  const target = fixedSize(layout);
  const original = decodeSize === "original" || contentFit === "none";
  // Looked up only when the source or the view's fixed size changes, not on every render.
  const entry = useMemo(
    () =>
      source === null || source === undefined
        ? undefined
        : entryFor(source, cachePolicy, original || target === undefined ? "original" : target),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sourceKey, cachePolicy, original, target?.width, target?.height],
  );
  // While this view shows the entry, the memory cache keeps it: evicting it would free nothing.
  useEffect(() => (entry === undefined ? undefined : retain(entry)), [entry]);
  const placeholderId = isHash(placeholder)
    ? JSON.stringify(placeholder)
    : sourceId(placeholder as ImageSource | undefined);
  const placeholderEntry = useMemo(
    () =>
      placeholder === undefined || isHash(placeholder)
        ? undefined
        : entryFor(placeholder, cachePolicy, target ?? "original"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [placeholderId, cachePolicy, target?.width, target?.height],
  );
  useEffect(() => (placeholderEntry === undefined ? undefined : retain(placeholderEntry)), [placeholderEntry]);
  const [hashImage, setHashImage] = useState<NativeImage | undefined>(undefined);
  const [imageSize, setImageSize] = useState<Size | undefined>(undefined);
  const [viewSize, setViewSize] = useState<Size | undefined>(undefined);
  const view = useRef<ImageView>(null);
  const callbacks = useRef({ onLoad, onError });
  callbacks.current = { onLoad, onError };

  useEffect(() => {
    if (!isHash(placeholder)) return setHashImage(undefined);
    let live = true;
    try {
      placeholderImage(placeholder).then(
        (image) => live && setHashImage(image),
        () => live && setHashImage(undefined),
      );
    } catch (error) {
      setHashImage(undefined);
      console.warn(String(error instanceof Error ? error.message : error));
    }
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeholderId]);

  useEffect(() => {
    setImageSize(undefined);
    if (entry === undefined) return;
    let live = true;
    entry.info().then(
      (info) => {
        if (!live) return;
        setImageSize({ width: info.width, height: info.height });
        callbacks.current.onLoad?.({ width: info.width, height: info.height });
      },
      (error: unknown) => live && callbacks.current.onError?.(errorEvent(error)),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry, sourceKey]);

  // scale-down compares the image with the view, so it reads the view's frame once the image's
  // size is known.
  useEffect(() => {
    if (contentFit !== "scale-down" || imageSize === undefined) return;
    const frame = view.current?.getFrame();
    if (frame !== undefined) setViewSize({ width: frame.width, height: frame.height });
  }, [contentFit, imageSize]);

  const resizeMode: ResizeMode = resizeModeFor(contentFit, imageSize, viewSize);
  const main = (
    <NitroImage
      {...rest}
      decodeSize={decodeSize}
      ref={view}
      layout={placeholder === undefined ? layout : FILL}
      style={placeholder === undefined ? style : undefined}
      image={entry?.loader}
      resizeMode={resizeMode}
      recyclingKey={entry?.key}
    />
  );
  if (placeholder === undefined) return main;
  const below = hashImage ?? placeholderEntry?.loader;
  return (
    <View layout={layout} style={style as ComponentProps<typeof View>["style"]}>
      {below === undefined ? null : <NitroImage decodeSize="view" layout={FILL} image={below} resizeMode="cover" />}
      {main}
    </View>
  );
}
