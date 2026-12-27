# @flyck/list

## 0.0.1-alpha.1

### Patch Changes

- a981d1a: Reuse unchanged iOS cell bindings, avoid unnecessary size scans in lists and combine bursts of inspector snapshots while preserving individual events.

  Lists without scroll consumers skip native scroll event delivery. Lists that track visible items reuse the last range while the data and visible indices stay the same. Percentage thresholds still update on every scroll.

- 70cc46b: The `List`'s debug warning about slow row binds is accurate now. It uses the display's frame budget at its current refresh rate (16.7 ms at 60 Hz, read from the native list), not a fixed 120 Hz one. It ignores binds that created a row's native views, the first of each row type included. It warns only when 5 of a type's last 20 binds ran over budget, and the message says exactly that. A new `onBind` prop reports each bind's duration and whether it created native views, for profiling in release builds.
- 940b277: `List`'s native view moved from `@flyck/ui` to a new package, `@flyck/list`, so apps that never render a list stop shipping it (about 200 KiB of native code on each platform; 62 KiB of Android download and 83 KiB zipped on iOS for hello-world). `List` is still imported from `@flyck/ui`. Apps that render a `List` add the package with `bunx flyck add list`. Without it, `List` renders on Nitro UI's `ListView`, without flyck's list fixes or `scrollToOffset`, and warns once in development.
- 70cc46b: On iOS, `List` prepares a cell ahead for each row type in the data that has none yet. While the list is idle, it renders the nearest offscreen row of that type into a spare cell, which the type's first cell takes over. The first photo in a chat of text no longer pays its row type's first-use cost (6–10 ms in a Release build) inside the frame that shows it. `prewarmRowsPerType` sets how many cells (default 1, at most 4); 0 turns it off. Android ignores it, since a type's first bind costs no more there than any other.
- Updated dependencies [50e5843]
- Updated dependencies [a981d1a]
- Updated dependencies [a981d1a]
- Updated dependencies [70cc46b]
- Updated dependencies [554838f]
- Updated dependencies [6c6a0db]
- Updated dependencies [1448568]
- Updated dependencies [940b277]
- Updated dependencies [70cc46b]
- Updated dependencies [b423a73]
- Updated dependencies [db821eb]
- Updated dependencies [41e8350]
- Updated dependencies [e981b71]
- Updated dependencies [d665d29]
- Updated dependencies [307ba4c]
- Updated dependencies [d39164e]
- Updated dependencies [63da491]
- Updated dependencies [28c6c4d]
- Updated dependencies [a855aa1]
  - @flyck/ui@0.0.1-alpha.1
