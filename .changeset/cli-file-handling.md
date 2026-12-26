---
"flyck": patch
---

`setup` and `doctor` keep the app's own files intact and read version ranges correctly. Removing a generated Android manifest block no longer deletes XML that shares a line with its opening marker. A property list key named `__proto__` is kept as an ordinary key. Icon and splash cleanup never removes the app folder or anything above it. In version ranges, `^0.0.1` no longer accepts `0.0.2`, and a comparator with trailing text such as `>=1garbage` matches nothing. The MCP server's file reader now refuses a file when a folder on its path is swapped for a link out of the project while the file is being read.
