# Flyck agent workflow

## Coordinate parallel work

- Keep the coordinator in the primary checkout. Run research, planning, review and read-only checks there. Shared workers must have disjoint file ownership.
- Use a linked worktree only for an implementation that needs a separate branch or PR. Use one per PR. Never create another checkout for a reviewer, test runner or nested helper. Use the orchestrator's worktree support when delegating.
- Limit isolated worktrees to **four per repository**. The coordinator budgets the entire batch, including nested delegations. Before dispatch, run `bun run workspace:doctor --workers N` with the number of **new** isolated workers (1 to 4). Stop isolated launches when it fails. Share work or finish a batch first. Keep at least **100 GB free**.
- Run `bun run workspace:status` at the start and end of each batch. Check the actual Git root of each checkout. Separate clones have separate worktree lists. Repeat the audit in each participating clone. Never remove another project's worktree.
- Treat **5 GB per linked worktree** as a warning. Investigate large directories before assigning more work. Aim for at most 20–30 GB of additional storage per rollout. Never copy ignored build outputs, credentials or an existing dependency tree into a worker.

## Validate once

- Workers run changed-file formatting and lint, affected package typechecks, focused tests and required code generation only. Prefer `bun install --frozen-lockfile --ignore-scripts` when dependencies are needed. Run a specific required preparation step explicitly.
- Keep workspace-wide builds, packaging, benchmarks, native builds, emulators and simulators on the integrated `main` checkout. Use the main push workflow once per integration. Do not bypass guards with direct toolchain calls. Report checks deferred to main.
- The coordinator owns combined validation, conflict resolution and cleanup. Include these constraints in each delegated task, including tasks whose workers cannot see this file.

## Finish and reclaim space

1. Run `bun run workspace:install` once per primary clone. It installs a local Git post-merge hook and preserves existing custom hooks. If a hook already exists, use the explicit cleanup command below.
2. Record the checkout path and branch at dispatch. Wait for the worker, its background tasks, reviews and any live servers to finish. Confirm the branch tip and local status. Never mark an active or shared checkout finished.
3. From the primary checkout, run `bun run workspace:clean --apply --finished "/absolute/worker/path"` for each finished implementation. This records the exact branch, path and commit in Git metadata. A merged checkout can be removed immediately. For an unmerged tip the marker stays pending. Before reusing a pending checkout, run `bun scripts/workspace.ts resume` inside it.
4. After merging, fetch `origin/main` and sync local main. The hook retries pending cleanup on local merges into main. Always run `bun run workspace:clean` to preview and `bun run workspace:clean --apply` after integration, including remote-only merges. Cleanup requires the exact commit to be reachable from `origin/main`. Squash and rebase merges can require manual review.
5. For excess native output, stop the relevant build first. In that checkout preview `bun run clean:builds`, then run `bun run clean:builds --apply`. Only ignored build directories under examples are eligible. Preserve app source, fixtures, credentials and local configuration.
6. Run `bun run workspace:doctor` again. Report unresolved warnings, retained worktrees and free space. Inspect orphan records with `git worktree prune --dry-run --verbose`. Never force-remove, discard edits, delete branches, purge global caches or prune offline volumes as routine cleanup.

The checks use Git, Bun, `du` and `lsof`. A dry run never marks a checkout finished. A missing process inspector blocks deletion. The launch check is a coordinator preflight, not a system-wide quota. Git hooks do not run on remote merges until the local checkout is synced.

# Orchestration

<!-- Orchestration -->

Use T3 Code to orchestrate the agents the new orchestrator V2 allows you to orchestrate multiple models for working together and the multiple providers of codex and claude, I have some recommendations for model selection and orchestration:

## Models

| Provider | Heavy         | Medium      | Light                      |
| -------- | ------------- | ----------- | -------------------------- |
| OpenAI   | gpt-6.3-astra | gpt-6.1-sol | gpt-6.1-terra / gpt-6-luna |
| Claude   | fable-5.2     | opus-5.5    | sonnet-5.5 / haiku-5.5     |

`Haiku` and `Luna` are very special models for short tasks such as research file reader and those tasks that wont consume more than 100K tokens.

`Opus`, `Fable` and sonnet are very good models for medium UI stuff cause they are good at understanding the context and design of the UI and the code.

## Workflow

I have a workflow for implementing features and working which contains some skills within the process they don't fallow an order but depending how deep we are on context we use it but those skills are:

- **ce-explain**: This I used it to verify if the AI is aligned with the user's intent, then got a back and forth conversation with the user to explain the feature and the context of the feature including research on the libraries internet and packages.
- **ce-plan**: This I used it to plan the feature implementation.
- **ce-work**: This I used it to work on the feature implementation.

These are goated skills that are used to implement features and work on them, but the real workflow for implementation itself is:

| Planners      | workers     | low workers | researcher             | reviewers     |
| ------------- | ----------- | ----------- | ---------------------- | ------------- |
| gpt-6.3-astra | gpt-6.1-sol | gpt-6-luna  | gpt-6-luna             | gpt-6.3-astra |
| fable-5.2     | opus-5.5    | sonnet-5.5  | sonnet-5.5 / haiku-5.5 | fable-5.2     |

Invoke **reviewers** for code review, implementation review, and security review on changed code. Use **gpt-6.3-astra** at **Low** effort for that role.

After the planning and research session I sent the `ce-work` message to the main thread with the fallowing context:
"Work on this feature into a goal with multiple agents and make sure you test every phase. And you do a code review and an implementation review as well. Make sure every phase is tested before go to the other one And commit it as well. Make a security review to make sure everything is working correctly. Use a browser or any test you need to make sure you cover the needed and everything is working correctly."

with the fallowing effort:

| Model         | Recommended Effort                |
| ------------- | --------------------------------- |
| gpt-6.3-astra | Medium / Low worker; Low reviewer |
| fable-5.2     | low                               |
| opus-5.5      | low                               |
| gpt-6-luna    | low(fast)                         |
| gpt-6.1-sol   | medium                            |
| gpt-6.1-terra | medium                            |
| sonnet-5.5    | medium                            |
| haiku-5.5     | medium                            |

<!-- Orchestration -->
