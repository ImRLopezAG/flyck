---
title: A running nitro-ui dev server keeps the old nitro-router plugin and rewrites the route tree with it
date: 2026-12-04
category: developer-experience
module: nitro-router/plugin (route tree generation in sync-lab)
problem_type: developer_experience
component: development_workflow
severity: medium
applies_when:
  - "You rebuilt apps/router/dist (`bun run build`) while a `nitro-ui start` dev server for an example app was running"
  - "Generated output (src/routeTree.gen.ts or node_modules/.cache/nitro-router) does not match what the current plugin source produces"
tags: [nitro-ui, dev-server, route-tree, generator, plugin]
---

# A running dev server keeps the old nitro-router plugin

## Context

`nitro-router/plugin` runs inside the Nitro UI bundler. `nitro-ui start` loads the plugin once, from `apps/router/dist`, and keeps it in memory for as long as the process lives. Its watcher regenerates the example app's route tree (`packages/examples/sync-lab/src/routeTree.gen.ts`, gitignored) and the generator's routes mirror (`packages/examples/sync-lab/node_modules/.cache/nitro-router/routes`) whenever a route file changes.

While building parallel routes, a fresh build of the plugin skipped `@name` slot folders, yet `src/routeTree.gen.ts` kept listing `/@player/queue`. `nitro-ui bundle` and the unit tests both used the new plugin. Every file edit also triggered the old dev server, which rewrote the tree and the mirror with the previous plugin, so a correct regeneration was undone seconds later. The source of the scan was right, the build was fresh, and the mirror still held the slot folder. The real cause showed up only when the bundle command printed `nitro-router devtools not started on port 8790: Failed to start server`: another process still held the devtools port.

A related symptom from the same quirk: after `apps/router/dist` is rebuilt, the running dev server can also lose `nitro-router/entry` and serve an `app.js` that starts with a bare `import "nitro-router/entry";`. The app then shows "Compiling JS failed: 'import' statement requires module mode".

## Guidance

After rebuilding `apps/router/dist`, stop every dev server for the example apps before trusting any generated file or device run, then start a fresh one:

```bash
# Find what still holds the bundler and devtools ports, then stop it.
lsof -ti tcp:8081 tcp:8790 | xargs kill
pkill -f 'nitro-ui-bundler/src/dev.ts'
# Regenerate with the current plugin, then start a fresh server.
bun run nitro-ui bundle --platform ios --output /tmp/check.js --asset-catalog /tmp/ac
bun run nitro-ui start
```

`nitro-ui ios` / `nitro-ui android` build and install the app but do not leave a dev server running, so start one before relaunching a debug build.

## Why This Matters

The stale server undoes correct output silently, with no error. It looks like a plugin bug, and you can lose a long debugging loop on generator code that is already right. Fixed slot or platform-variant routes reappearing in the main tree are the typical sign.

## When to Apply

Any time `apps/router` was rebuilt while an example app's dev server was up. Apply it before reading `routeTree.gen.ts`, the routes mirror or the slot registry, and before a simulator or emulator check of plugin behavior. The bundler's "devtools not started on port 8790" message is the giveaway that an older process is still running.

## Examples

- Fixed: slot folders were skipped by the new scan, but `/@player/queue` stayed in `routeTree.gen.ts` until the old server (holding ports 8081 and 8790) was killed and the tree was regenerated.
- Fixed: a debug build showed "Compiling JS failed" because the old server served `import "nitro-router/entry"` unbundled; restarting `nitro-ui start` fixed it.

Prevention, not yet built: the plugin could record its own build identity in the generated files and warn when a running server's plugin differs from the one in `dist`. That needs plugin code and is left as a proposal.
