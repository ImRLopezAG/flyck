---
"@flyck/style": patch
---

Classes reading a runtime root variable (a `--color-theme-*` one, which the app theme sets, or one listed in the new `runtimeVariables` plugin option) now compile as dynamic, so `setRootVariables` updates them even when the variable is unconditional on `:root`. Other root variables, including Tailwind's palette colours, stay constants; in development, setting one with `setRootVariables` warns once.
