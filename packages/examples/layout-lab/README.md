# Layout Lab

A small app that keeps its routes in `src/app` instead of `src/routes`, colocates `modules/` and `__tests__/` folders with them, and imports through the `@/*` tsconfig alias.

## Run it

From the repository root:

```sh
bun install
bun run build                 # native bundles read nitro-router from apps/router/dist
cd packages/examples/layout-lab
bun run ios -- --device <simulator UDID>
bun run android -- --device <emulator serial>
```

A fresh checkout has no `src/routeTree.gen.ts`; it is generated on the first bundle or native build.

Harness tests: `bunx nitro-ui test --platform ios --device <id>` (or `--platform android`).

## What it shows

| Feature                                                                              | Where                                                |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| `routesDirectory: "app"`                                                             | `app.json`, `src/app/`                               |
| `routeFileIgnorePattern` keeps `modules/` and `__tests__/` out of the route tree     | `app.json`, `src/app/modules/`, `src/app/__tests__/` |
| An `@/*` alias import picks the `.ios` file on iOS and the shared file on Android    | `src/app/index.tsx`, `src/app/modules/greeting*.ts`  |
| `.ios`/`.android` modules in an ignored folder are never routes or not-found screens | `src/app/modules/PlatformBadge.*.tsx`                |
| An iOS-only route shows the not-found screen on Android                              | `src/app/about.ios.tsx`                              |
