---
"@flyck/env": patch
---

The env plugin now inlines only references bound to the env import; a parameter, local or catch binding with the same name is left alone.
