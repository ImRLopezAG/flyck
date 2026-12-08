---
"@flyck/i18n": patch
---

Catalog validation accepts a translation that uses an argument with a different but compatible role, such as `{count} ファイル` for an English plural or `{n, number}` for `{n}`; it still fails on unknown or missing arguments and on roles that format another kind of value.
