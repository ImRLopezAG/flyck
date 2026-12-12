---
"@flyck/ui": patch
---

The `@flyck/list` build check no longer fails development builds of apps that use `@flyck/ui` without `@flyck/list`. Development bundles keep every export for hot reload, so the check can't tell whether `List` renders there; `List` itself still throws in development when it renders without the package.
