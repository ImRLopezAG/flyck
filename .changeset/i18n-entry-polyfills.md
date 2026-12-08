---
"@flyck/i18n": patch
---

The router entry loads the Intl plural-rule and relative-time polyfills itself, so apps that never import `@flyck/i18n` directly still format plurals correctly on Hermes.
