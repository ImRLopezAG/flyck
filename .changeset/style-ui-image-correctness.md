---
"@flyck/style": patch
"@flyck/ui": patch
"@flyck/image": patch
---

Correct unusual class names, CSS clamp bounds, variable fallbacks and cycles, escaped quotes, and changing group names. Run overdue frame tasks promptly, preserve app components' platform props when they shadow UI imports, and reject malformed ThumbHash placeholders immediately.

Preserve prototype-named classes in generated bundles and keep cyclic custom properties invalid when inherited. Respect named class expressions, TypeScript enums, and namespace scopes when stripping platform props.
