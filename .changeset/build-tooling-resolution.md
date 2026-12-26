---
"flyck": patch
"create-flyck": patch
"@flyck/devtools": patch
"@flyck/i18n": patch
---

Build tooling resolves modules the way TypeScript and Node do, and devtools and i18n keep what they promise.

- tsconfig `paths` from a base config shared by two `extends` parents now apply through the later parent, as TypeScript reads them.
- Development builds compile a linked workspace package from `src` when its `exports` is a root shorthand (a string or a conditions object), and when a nested condition matches nothing they try the next one, as Node does. An explicit `null` export still blocks.
- The `linking` option treats schemes and domains that differ only in case as one entry, keeping the first spelling.
- When an app's setup fails, the `cd` line in the resume instructions enters a folder whose name holds `$`, a backtick, a quote or a space exactly as named.
- The devtools network panel no longer shows the credentials or query values of a URL nested in a path segment, such as an image proxy's `/proxy/https%3A%2F%2F…`, and refuses to mock or replay such a URL.
- i18n extraction picks up route option functions written with quoted keys, such as `'screenOptions': ({ t }) => …`, and quoted `headerSearch` and `placeholder` keys.
