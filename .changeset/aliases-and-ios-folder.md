---
"flyck": patch
---

The route plugin now prefers an exact tsconfig path alias over a wildcard one, as TypeScript does, and `flyck setup` edits the iOS app's folder rather than a widget extension's that sorts before it.
