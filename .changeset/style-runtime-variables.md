---
"@flyck/style": patch
---

Classes reading a runtime root variable (any `--color-*` one, or one listed in the new `runtimeVariables` plugin option) now compile as dynamic, so `setRootVariables` updates them even when the variable is unconditional on `:root`. Other root variables stay constants; in development, setting one with `setRootVariables` warns once.
