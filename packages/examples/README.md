# flyck examples

- [Atlas](./atlas/README.md) is a standalone native AI chat and registry gallery with local Qwen, offline examples, Markdown and Lottie.
- `chat-bench`: A messenger built on most of flyck's packages, around a 10,000-message chat benchmark on flyck's `List`, with exact row heights, paging and one incoming message per second.

It also hosts the framework's device test suite: `__tests__` checks the app, and `__tests__/lab` checks the framework's features (tabs, stacks, sheets, slots, forms, auth adapters, telemetry, intl, notifications and more), mostly against route trees each test builds itself. Settings › Developer › Lab holds the routes those tests need from the real app. Run it with `bun run test:ios` or `bun run test:android` from `chat-bench`.

- `hello-world`: the create-flyck starter with no features added, the size floor for a Flyck app. Measure it with `flyck release … --report-size` or `flyck size`.
- `list-bench-flyck`, `list-bench-flashlist`, `list-bench-legendlist`: one chat screen on flyck's `List`, FlashList v2 and Legend List, with the same rows, data and native probe. The two React Native apps sit outside the Bun workspace and have their own npm install. `scripts/run-list-bench.ts` at the repository root runs the benchmark.
