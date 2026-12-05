# Chat example

A small messaging app built on nitro-router's public exports. It shows how notifications, an offline outbox, toasts and sign-in fit together.

## Run it

```sh
# From the repository root: install, and build nitro-router, which native bundles read from apps/router/dist.
bun install
bun run build

cd packages/examples/chat
bun run server              # the dev backend on http://localhost:8787
bun run ios -- --device <simulator UDID>
# Android: forward the server's port to the emulator first, then install.
adb reverse tcp:8787 tcp:8787
bun run android -- --device emulator-5554
```

Sign in with **Sign in** and pick a user on the dev page. Run the harness tests with `bunx nitro-ui test --platform ios|android --device <id>`, and the server tests with `bun run test`.

## The dev backend

`server/index.ts` is one Bun server that keeps everything in memory:

- **An OpenID Connect provider** with discovery, an authorization page, a PKCE-checked token endpoint, refresh tokens, ES256 ID tokens, JWKS and logout. Its page offers Ada and Grace with no password, so it is for local development only.
- **The chat API** behind a bearer token: `GET /api/chats`, `GET /api/chats/:id/messages`, and `POST /api/chats/:id/messages`. The POST takes an `Idempotency-Key` header, so a message the outbox sends again is stored only once.

The app reaches it at `http://localhost:8787` with `allowInsecureLocalhost`. A real app points `createOidcAdapter` at its identity provider over HTTPS, or uses `nitro-router/auth/workos`.

## What it shows

| Feature                                                                                                       | Where                                                                                   |
| ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Sign-in with the OIDC adapter, `requireAuth`, return to a deep link after login, and stack resets on sign-out | `src/auth.ts`, `src/routes/_authed.tsx`, `src/routes/login.tsx`                         |
| A biometric app lock, switched on in Settings, that asks on cold start and after 30 s in the background       | `src/auth.ts`, `src/routes/_authed/settings/index.tsx`                                  |
| Foreground notifications: none for the open chat, a banner for another chat                                   | `notification.foreground` in `src/routes/_authed/chats/$id.tsx`                         |
| A notification Reply action that sends the typed text                                                         | `notification.onAction` in the same route, and the scheduled notifications in Settings  |
| An offline outbox in MMKV that sends in order once online, with a toast                                       | `src/outbox.ts`, `src/accountOutbox.ts`, and `ConnectionBanner` in `src/components.tsx` |
| Toasts                                                                                                        | `toast` on `__root`, and the outbox and reply toasts                                    |
| Deep links (`chat://chats/2`, `https://chat.example.com/chats/2`) and sharing a chat's link                   | `linking` in `app.json` and `src/router.tsx`, and `share` in the chat route             |
| The composer form and keyboard avoidance                                                                      | `useRouteForm` and `keyboard` in the chat route                                         |
| The header search bar bound to `?q=`                                                                          | `headerSearch` in `src/routes/_authed/chats/index.tsx`                                  |

## The outbox and accounts

Every queued message records the account that wrote it, and the stored queue is kept per account. Only the signed-in account's messages are shown, counted in the banner, or sent, and a message is sent only with that account's token. Signing out does not delete the queue: the messages stay on the device and go out when the same account signs in again. Another account that signs in on the device never sees or sends them. Messages queued before this split carry no account and are never sent.

Push delivery needs APNs and FCM credentials, so Settings schedules local notifications in place of pushes from a server. The routing is the same for both.
