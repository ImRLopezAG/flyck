---
title: A regression test ported from one counterexample shows that counterexample is closed, not that the rule holds
date: 2026-12-26
category: developer-experience
module: bug fixes across packages (auth vault, purchases, device audio, devtools, style, router, build tooling)
problem_type: workflow_issue
component: development_workflow
severity: high
applies_when:
  - "You are fixing a bug found by a model checker, a fuzzer or a reviewer's single reproduction"
  - "The fix adds a staleness guard after an await, or narrows or widens a matching rule"
  - "The fix changes a function other code in the repo already calls"
tags: [regression-tests, race-conditions, code-review, model-checking, stale-completions]
---

# A regression test ported from one counterexample shows that counterexample is closed, not that the rule holds

## Context

A model-checking pass confirmed 46 defects on `main`. Each was fixed test-first: the recorded counterexample became a regression test, the test failed, the fix made it pass, and the package's suite stayed green. On that evidence every unit was reported as verified.

Three independent review passes then found that eleven of those fixes were narrower than the rule they claimed, and five changed behaviour for inputs that had worked before. None of this showed in the tests, because each test replayed the one ordering or input the counterexample named. The follow-up fixes are pending in the same pull request as the originals.

## Guidance

Treat the ported test as proof of one thing only: this ordering, or this input, no longer breaks the rule. Before calling a fix complete, do three more things.

**1. For a stale-completion fix, enumerate where the other actor can run, not only where the counterexample put it.**

The counterexample places the interfering step at one point. The rule usually has to hold at every point. Write down each `await` in the function and ask what happens if the other operation starts before it, during it and after it.

The credential vault in `packages/auth/src/vault.ts` shows how far this goes. The first fix discarded an unlock read that began before a wipe. Later rounds had to cover, one at a time:

- a read that began during the wipe's deletes
- a sign-out from an unlocked vault, which does not wipe at all
- a lock-setting change between the two
- unlock's own cleanup running after a setting change had rewritten the copies

The fix that finally held ties invalidation to the state change itself: deleting a stored credential bumps the generation, whichever path caused the delete. Guarding each caller as it was reported did not converge.

The same shape appeared in `packages/purchases/src/core.ts`, where the fix first evaluated "has the store withdrawn this purchase" before the `await` it needed to be evaluated after, and in `packages/device/audio/src/player.ts`, where a second callback could replace the load after the first re-check.

**2. For a fix that changes a matching rule, test the inputs the old rule got right.**

Fixing one input by loosening or tightening a rule moves the boundary for every other input. Add cases for ordinary inputs next to the broken one.

- The devtools URL display in `packages/devtools/src/networkProtocol.ts` was fixed to withhold a nested URL, and the first version hid every path segment containing `@` or `=`, including `/users/@me`.
- The export resolver in `packages/flyck/src/plugin/workspaceSource.ts` was fixed to fall through an unmatched condition, and then picked a later condition over an array target that Node resolves first.
- `packages/create-flyck/src/install.ts` was fixed to quote a folder name for a POSIX shell, and then printed single quotes on Windows, where `cmd.exe` reads them literally.

**3. For a fix to a shared function, read its other callers.**

`workspacePackages` in `scripts/pack-all.ts` was fixed to expand a wildcard in any path segment. `scripts/generate-example-trees.ts` calls it and assumed every result under `packages/examples/` is an app with an `app.json`. The fix made it see a native module nested in an example, which would have failed `bun run generate:examples` on `main`. Workers run focused tests only, so nothing they ran covered that script. A search for the function's callers would have.

## Why This Matters

The per-unit reports said "verified", and that word was read as "the fix is complete". It meant "the recorded failure no longer reproduces and the package's tests pass". The gap between the two was only visible to a reviewer told to break the fix with a different ordering or input.

Two of the fixes were security-relevant (credentials restored after sign-out, entitlement kept after revocation). A fix that closes the reported case and leaves the neighbouring one open is worse than it looks, because the changeset then states the rule as true.

## When to Apply

- Whenever a fix's test is a replay of a single reproduction.
- Before reporting a concurrency fix as done: the report should list the orderings considered, not only the test that passes.
- When briefing a reviewer: ask for a different ordering or input than the test uses, and for callers of anything the fix changed. Reviews briefed this way found the gaps; a general "review this diff" pass did not.

## Examples

A decode loop that stops after a fixed number of rounds fails open. The devtools fix first decoded a path segment up to five times before judging it, so a sixth level of encoding showed through. The version that held decodes until nothing changes, and the display and the replay gate share one check so they cannot disagree.

## Related

- `docs/plans/2026-12-26-0843-fix-tla-bug-hunt-fixes-plan.md` records the 46 defects and the rule each breaks.
