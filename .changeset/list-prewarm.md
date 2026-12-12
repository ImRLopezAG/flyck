---
"@flyck/ui": patch
"@flyck/list": patch
---

On iOS, `List` prepares a cell ahead for each row type in the data that has none yet. While the list is idle, it renders the nearest offscreen row of that type into a spare cell, which the type's first cell takes over. The first photo in a chat of text no longer pays its row type's first-use cost (6–10 ms in a Release build) inside the frame that shows it. `prewarmRowsPerType` sets how many cells (default 1, at most 4); 0 turns it off. Android ignores it, since a type's first bind costs no more there than any other.
