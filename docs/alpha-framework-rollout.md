# Flyck alpha framework rollout

The integration branch groups independently reviewable changes. Each child PR targets
`rollout/alpha-framework`. Review the combined diff before merging into main.
Keep the existing release version until the release is prepared.

| Area               | What to verify                                                                                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Navigation         | Rapid push, pop and replace sequences keep native and router stacks aligned. Cold links, optional segments, nested tabs and reduced motion preserve back behavior. |
| Stock dependencies | Verify each remaining patch against an installed app. Report missing native capabilities and document any unavoidable upstream dependency.                         |
| Recovery           | Replay one offline mutation across a lost acknowledgement with a stable idempotency key. Exercise Android activity destruction and foreground notifications.       |
| Diagnostics        | Attribute startup time to packages, distinguish JS stalls from native thread contention, and compare equivalent release workloads at 60 and 120 Hz.                |
| Loading            | Bound image decode work and cache usage under pressure. Load routes on demand, deduplicate prefetches and cancel obsolete requests.                                |
| Agent tools        | Provide local MCP tools, CLI assistance, project context, agent skills, versioned migration previews and documentation answers with sources.                       |
| Adaptive UI        | Check tablet and foldable navigation, drag and drop, keyboard shortcuts and pointer interactions on both platforms.                                                |
| Media and hardware | Check background playback, system controls, picture in picture, document capture and OCR. Record Bluetooth, NFC and map hardware coverage.                         |
| Developer tools    | Preserve navigation and state across compatible edits. Exercise network mocks and replay, database inspection, accessibility audits and upgrade diagnostics.       |
| Visual testing     | Compare native screenshots at multiple viewport sizes with reproducible baselines and inspect failures by screen and platform.                                     |

## Integration checks

- Run focused tests and changed-code checks for each PR. Track missing device evidence separately.
- Check the combined tree for conflicting dependency, generated binding, CLI, sidebar and public export changes.
- Keep native builds and emulator suites on main. Record the OS, device, refresh rate and renderer for physical benchmarks. Never report a fixture as a hardware result.
- Keep developer tools out of release builds and credentials out of generated context, recordings and fixtures.
