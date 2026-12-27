---
"flyck": patch
"create-flyck": patch
"@flyck/devtools": patch
"@flyck/i18n": patch
---

Build tooling resolves modules the way TypeScript and Node do, and devtools and i18n keep what they promise.

- tsconfig `paths` from a base config shared by two `extends` parents now apply through the later parent, as TypeScript reads them.
- Development builds compile linked workspace packages from `src` for root shorthand and conditional exports, including array targets. Arrays and conditions follow Node's fallback order, and an `exports` field Node rejects as invalid is left to the bundler.
- The `linking` option treats schemes and domains that differ only in case as one entry, keeping the first spelling.
- App setup instructions consistently format `cd` commands on Windows and POSIX. They quote paths with spaces and handle names beginning with `-` on POSIX. On Windows, a folder name containing `%`, `!`, `$`, a backtick, square brackets or curly double quotes gets a plain instruction to open the folder instead of a command.
- The devtools network panel hides URLs nested in the path, including plain `/proxy/https://…`, encoded `/proxy/https%3A%2F%2F…` and protocol-relative `/proxy///example.com/…`, and refuses to mock or replay them. Ordinary drive paths such as `/proxy/C:/report.pdf` stay eligible. The panel also withholds `mailto:`, `tel:`, `sms:`, `data:` and `javascript:` URIs in the path and private path names encoded more than once.
- i18n extraction picks up route option functions written with quoted keys, such as `'screenOptions': ({ t }) => …`, and quoted `headerSearch` and `placeholder` keys.
