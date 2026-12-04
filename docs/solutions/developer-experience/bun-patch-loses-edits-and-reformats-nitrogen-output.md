---
title: Re-running bun patch drops uncommitted edits, and bun install reformats nitro-router's nitrogen JavaScript
date: 2026-12-04
category: developer-experience
module: patches (nitro-ui-navigation, nitro-ui-renderer) and apps/router/nitrogen
problem_type: developer_experience
component: development_workflow
severity: medium
applies_when:
  - "You are extending a Nitro UI patch under patches/ with `bun patch`"
  - "`git status` shows changes under apps/router/nitrogen/generated/shared/javascript/ that you did not make"
tags: [bun-patch, nitro-ui, nitrogen, patches, workflow]
---

# Re-running bun patch drops edits; bun install reformats nitrogen output

## Context

Nitro UI fixes ship only as `bun patch` patches in `patches/` (listed under `patchedDependencies` in the root `package.json`). Extending one, such as the status bar and predictive back work on `nitro-ui-navigation@0.3.0`, means editing the unpacked copy in `node_modules` and committing it back into the patch file. Two things went wrong while doing that.

1. Running `bun patch nitro-ui-navigation@0.3.0` again, for example to reopen the package after a break, threw away every edit made since the last `bun patch --commit`. A whole round of controller fixes had to be redone.
2. `bun install` and `bun patch --commit` rewrite `apps/router/nitrogen/generated/shared/javascript/*` (nitro-router's own generated bindings) with formatting-only changes. The diff looks like real changes, and `bun run format:check` can fail on it.

## Guidance

- Run `bun patch --commit <path>` before anything that might re-run `bun patch` on the same package. Treat `bun patch <pkg>` as "reset to the last committed patch", not "reopen".
- Commit often while extending a patch. A patch made of several small committed rounds is still one patch file.
- After `bun install` or `bun patch --commit`, restore the reformatted nitrogen files from git rather than committing them. Regenerate them only through nitrogen when a spec under `apps/router/src/specs/` changes, then run `bun run format`.
- Check that a fresh `bun install` applies every patch cleanly before committing the unit.
- A patch to `nitro-ui-renderer@0.3.0` was also needed: on iOS the window's root view controller, which decides status bar style and supported orientations, comes from nitro-ui-renderer, not nitro-ui-navigation. Patch where the system actually asks.

## Why This Matters

The lost edits fail silently. The package still builds, so the loss shows up only when a device check that passed earlier fails again. The nitrogen reformat makes unrelated files show up in a unit's commit and in review diffs.
