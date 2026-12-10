---
"@flyck/purchases": patch
---

Handle each transaction on its own so one failure no longer withholds every entitlement, fail a purchase only for the bought product, and reuse backend verdicts across refreshes.
