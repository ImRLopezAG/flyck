# Native Studio

Open **You → Settings → Developer → Native Studio**. The host routes live under [Settings](../app/settings/studio). Their native tabs use SF Symbols and scroll minimization where available on iOS, and drawable icons with labeled Material navigation on Android. The host uses the existing sign-in guard. The examples use English copy.

## Choose a styling backend

In Form or Assistant, switch between Tailwind and StyleX. Switching remounts the example and discards its local state. To reuse one implementation, import its own file and copy the shared behavior it imports. The Studio barrel exports both variants for comparison. Keep only the chosen Flyck style plugin in a single-backend app.

| Screen    | Tailwind                              | StyleX                            | Shared behavior                                                                                             |
| --------- | ------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Contact   | [TailwindForm](form/TailwindForm.tsx) | [StyleXForm](form/StyleXForm.tsx) | [ContactForm](form/ContactForm.tsx) and [validation](form/contact.ts)                                       |
| Assistant | [TailwindChat](chat/tailwind.tsx)     | [StyleXChat](chat/stylex.tsx)     | [ChatView](chat/chat-view.tsx), [session](chat/session.ts), [provider](chat/stream.ts) and native rendering |

The contact screen focuses the first invalid field, uses the native picker and switch, then asks for confirmation before updating its in-memory summary. Connect the confirmed action to your persistence layer. Use a route with keyboard avoidance enabled for the form.

The assistant runs a local sample stream. Supply a `ChatProvider` to use a model. It receives conversation history, picked media metadata and an abort signal and returns an async iterable of text or UTF-8 chunks. Keep credentials on a server. Forward cancellation to the transport and arrange separate authorized uploads for temporary file URLs. The sample sends nothing off-device. Use `keyboard="route"` if your route already adds keyboard insets.

The assistant uses the [TextMetrics app module](../../Modules/TextMetrics) for native styled runs, links, measurement and code. Include this module in your native project when moving the example. Supply the Android drawables used by the controls or replace their names. Enable the clipboard, haptics and image picker modules through the Flyck device plugin. The Markdown subset covers headings, paragraphs, lists, quotes, inline emphasis and code, links, rules and fenced code. HTML is never executed.

## Library

- Swipe a row to pin it or use its detail button. Adaptive panes respond to window size, safe areas and text scale, including when a foldable opens or a tablet enters split view. They do not read physical hinge coordinates.
- Private note demonstrates biometric-only and device-credential prompts. It relocks on background or loss of focus. Configure the auth plugin and Face ID usage description. The sample string is public. Protect real secrets with secure storage and enforce access on the server.
- Synchronization reads Flyck's native network and sync stores. A connected device with no sync history shows Online. Queued and failed counts remain visible offline.
- Live Activity runs a manual export preview. Start, advance and end it. Leaving the mounted example releases the listener and activity. On Android, configure notification permission and promotion for Live Updates. Without promotion it requests a standard ongoing notification. A denied request leaves progress in the app.
- On iOS, enable Live Activities and add [StudioActivity.swift](native/StudioActivity.swift) to a WidgetKit extension target. Include `StudioActivity()` in its widget bundle for iOS 16.1 or later. Flyck starts activities on iOS 16.2 and later. Use one matching attributes declaration per target. Chat Bench enables the activity plugin but does not ship that extension. The system selects the Lock Screen or Dynamic Island presentation.
- [Feedback](native/Feedback.tsx) provides selection and outcome haptics plus fade and reveal animations that respect Reduce Motion.

For live theme edits open **Flyck DevTools → Tools → Design → Playground**. Copy the generated theme into the configured theme entry. Chat Bench uses [lib/theme.ts](../lib/theme.ts). Merge existing platform colors if you want to retain them.

## Verification

Run `bun test --isolate test/experience-*.test.ts` from chat-bench. On a native build, check both appearance modes and large text, navigation and keyboard dismissal, rotate and resize, and try the screen-reader alternatives to swipes. Exercise picker cancellation, stopping and retrying, authentication cancellation and backgrounding, offline queues, and promotion denial. Verify each activity surface on compatible hardware.
