# @flyck/flags

## 0.0.1-alpha.1

### Patch Changes

- a981d1a: Preserve callback receivers, share the clipboard listener across mounted readers, and isolate widget and feature flag subscriber errors. Distinguish absent drawer parameters from literal strings and validate release names before generating artifacts.
- 4fae8e7: Revoked or expired store purchases lose access even when backend verification fails or has not answered yet. Flags and variants with prototype-property names behave like other names, and late permission checks no longer overwrite a request's answer.

  Pending replacements preserve only the entitlements their configured, non-consumable products cover. Confirmed purchases update access independently, and a later store refresh can apply revocations or expiry while earlier verification is still pending.

  Google Play purchase tokens finish once all their consumable products have been delivered. Products on a shared receipt receive separate verification verdicts.

- bb928ae: Don't refresh flags while auth is still loading, and clear the saved snapshot when the user changes.
- 12bfef8: Don't report an exposure for a variant route whose assigned variant has no screen; correct the declaration doc.
- a981d1a: Stop queued links and restoration when a window disconnects. Resume sockets on window promotion and respect offline backoff. Avoid duplicate image requests and allow feature flags to refresh after a synchronous provider failure. Discard pending telemetry and route context on consent revocation.
- Updated dependencies [bc4f34f]
- Updated dependencies [c1ed34a]
- Updated dependencies [9750882]
- Updated dependencies [421ac2d]
- Updated dependencies [a981d1a]
- Updated dependencies [fcf07d1]
- Updated dependencies [fd53a59]
- Updated dependencies [9a5f0bc]
- Updated dependencies [82c43f1]
- Updated dependencies [8205d83]
- Updated dependencies [0bb88f4]
- Updated dependencies [279b1fb]
- Updated dependencies [cc30e0e]
- Updated dependencies [8ae65e6]
- Updated dependencies [8fe78ad]
- Updated dependencies [e0c2269]
- Updated dependencies [a981d1a]
- Updated dependencies [93c021f]
- Updated dependencies [d3faf06]
- Updated dependencies [27bb1f4]
- Updated dependencies [fca3ae1]
- Updated dependencies [f5ef71d]
- Updated dependencies [19a5b1e]
- Updated dependencies [f9abbd7]
- Updated dependencies [73d079d]
- Updated dependencies [ea1ddc4]
- Updated dependencies [ccb84fe]
- Updated dependencies [16c8317]
- Updated dependencies [0bd5c4e]
- Updated dependencies [40aa498]
- Updated dependencies [c30a58f]
- Updated dependencies [a981d1a]
- Updated dependencies [8f5242d]
- Updated dependencies [e6c2c64]
- Updated dependencies [cd72b0c]
- Updated dependencies [c03b5b8]
- Updated dependencies [2ec6af8]
- Updated dependencies [c3d7879]
- Updated dependencies [84b9c2a]
- Updated dependencies [8b4d3c1]
- Updated dependencies [0e4bdd4]
- Updated dependencies [ce8fee0]
- Updated dependencies [14e5d2d]
- Updated dependencies [71980e6]
- Updated dependencies [4984930]
- Updated dependencies [db821eb]
- Updated dependencies [e7c29a4]
- Updated dependencies [ab720d2]
- Updated dependencies [20bd523]
  - flyck@0.0.1-alpha.1

## 0.0.1-alpha.0

### Patch Changes

- Updated dependencies
  - flyck@0.0.1-alpha.0
