---
"@flyck/env": patch
---

A backslash inside single or backtick quotes in a `.env` file is now a literal character, so `A='x\'` closes the value instead of running on into the next line. Double-quoted escapes are unchanged.
