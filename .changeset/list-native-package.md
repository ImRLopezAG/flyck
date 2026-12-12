---
"@flyck/list": minor
"@flyck/ui": minor
---

`List`'s native view moved from `@flyck/ui` to a new package, `@flyck/list`, so apps that never render a list stop shipping it (about 200 KiB of native code on each platform; 62 KiB of Android download and 83 KiB zipped on iOS for hello-world). `List` is still imported from `@flyck/ui`. Apps that render a `List` add the package with `bunx flyck add list`. Without it, `List` renders on Nitro UI's `ListView`, without flyck's list fixes or `scrollToOffset`, and warns once in development.
