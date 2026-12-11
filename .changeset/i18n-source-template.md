---
"@flyck/i18n": minor
---

The source locale's catalog is now a `messages.pot` template: each entry keeps its text in `msgid`, and `msgstr` stays empty instead of repeating it. Other locales stay `<locale>.po`. An app with an older `<sourceLocale>.po` keeps building in development; the next `flyck i18n extract` (or dev build) writes `messages.pot` and removes the old file. A production build or `flyck i18n check` before that reports that `messages.pot` is missing. The app bundle is unchanged.
