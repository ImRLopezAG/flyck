---
"@flyck/i18n": patch
---

The bundler plugin packs the CLDR likely-subtags table that `@formatjs/intl-getcanonicallocales` ships, and that `Intl.Locale#maximize`, `#minimize` and locale matching read. The packed table is decoded the first time something reads it, with the same keys, values and key order. An app's `main.hbc` is about 153 KiB smaller, and the table is no longer built at startup. If the formatjs module does not have the expected shape, or the packed form does not decode back to the same table, the module is left unchanged.
