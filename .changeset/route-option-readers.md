---
"flyck": patch
---

The route plugin reads `navigator`, `accessory` and `linking` only from the options a route file passes to its route constructor, so a property with the same name elsewhere in the file no longer fails generation.
