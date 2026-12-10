# flyck examples

- `chat-bench`: the example app. A messenger built on most of flyck's packages, around a 10,000-message chat benchmark on flyck's `List`, with exact row heights, paging and one incoming message per second.

It also hosts the framework's device test suite: `__tests__` checks the app, and `__tests__/lab` checks the framework's features (tabs, stacks, sheets, slots, forms, auth adapters, telemetry, intl, notifications and more), mostly against route trees each test builds itself. Settings › Developer › Lab holds the routes those tests need from the real app. Run it with `bun run test:ios` or `bun run test:android` from `chat-bench`.
