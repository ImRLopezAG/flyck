---
"@flyck/env": patch
---

The env plugin no longer fails the build on code with array holes, such as `const [, b] = list`.
