# @flyck/image

## 0.0.1-alpha.1

### Patch Changes

- bc4f34f: Defer route code until it is needed and warm likely destinations without running data loaders. Adapt image loading and memory cache limits to device capacity and memory pressure.
- a981d1a: Stop queued links and restoration when a window disconnects. Resume sockets on window promotion and respect offline backoff. Avoid duplicate image requests and allow feature flags to refresh after a synchronous provider failure. Discard pending telemetry and route context on consent revocation.
- 026e46e: A new package, `@flyck/image`, adds an `Image` component with a disk and memory cache. Remote images are downloaded once into the app's cache directory and reused across launches, views showing one image share one download and one decoded copy, and Nitro UI's `Image` view decodes at the view's size off the main thread. It shows a `placeholder` (another image, a BlurHash or a ThumbHash) while loading, supports `contentFit` (`cover`, `contain`, `fill`, `none`, `scale-down`), `cachePolicy`, `Image.prefetch()`, `onLoad` with the size and `onError` with the HTTP status. Add it with `bunx flyck add image`; apps without it ship none of its native code.
- b423a73: Correct unusual class names, CSS clamp bounds, variable fallbacks and cycles, escaped quotes, and changing group names. Run overdue frame tasks promptly, preserve app components' platform props when they shadow UI imports, and reject malformed ThumbHash placeholders immediately.

  Preserve prototype-named classes in generated bundles and keep cyclic custom properties invalid when inherited. Respect named class expressions, TypeScript enums, and namespace scopes when stripping platform props.
