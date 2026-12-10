---
"flyck": patch
---

Keep commas inside tsconfig strings: reading a tsconfig.json no longer drops a comma that comes before `}` or `]` inside a string, such as a `paths` target `"./src/a, ]"`.
