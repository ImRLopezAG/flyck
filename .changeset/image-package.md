---
"@flyck/image": minor
---

A new package, `@flyck/image`, adds an `Image` component with a disk and memory cache. Remote images are downloaded once into the app's cache directory and reused across launches, views showing one image share one download and one decoded copy, and Nitro UI's `Image` view decodes at the view's size off the main thread. It shows a `placeholder` (another image, a BlurHash or a ThumbHash) while loading, supports `contentFit` (`cover`, `contain`, `fill`, `none`, `scale-down`), `cachePolicy`, `Image.prefetch()`, `onLoad` with the size and `onError` with the HTTP status. Add it with `bunx flyck add image`; apps without it ship none of its native code.
