---
"@flyck/env": patch
---

Stop an empty `.env` value from swallowing the next line (which could inline a secret into the bundle).
