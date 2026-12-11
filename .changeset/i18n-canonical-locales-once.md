---
"@flyck/i18n": patch
---

The `Intl.getCanonicalLocales` polyfill now reuses the copy of the locale alias table that `@formatjs/intl-locale` already ships. This makes an app's `main.js` about 245 KiB smaller. It still installs only when the runtime's implementation fails the formatjs check.
