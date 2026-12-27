# @flyck/env

## 0.0.1-alpha.1

### Patch Changes

- 90b1d31: The env plugin no longer fails the build on code with array holes, such as `const [, b] = list`.
- 7837bc9: Under Bun, a process variable that is only Bun's copy of `.env`, `.env.local` or `.env.[NODE_ENV]` no longer beats a platform file such as `.env.ios`. Any other process value still wins.
- 0079910: A backslash inside single or backtick quotes in a `.env` file is now a literal character, so `A='x\'` closes the value instead of running on into the next line. Double-quoted escapes are unchanged.
- 7cad7cb: Stop an empty `.env` value from swallowing the next line (which could inline a secret into the bundle).
- a165cc7: A value already in the process environment now always wins over `.env` files. The heuristic that treated a process value equal to a file value as Bun's copy of that file is gone.
- b4a38b9: A `__proto__` name in a `.env` file is now ignored with a warning naming the file, and the loaded env records have no prototype a name could reach.
- 11b790b: The env plugin now inlines only references bound to the env import; a parameter, local or catch binding with the same name is left alone.
- 9767d76: Reject unknown `@flyck/env/plugin` option keys instead of silently ignoring them.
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
