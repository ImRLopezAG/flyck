# Atlas

Atlas is a standalone Flyck app for iOS and Android with the application ID `dev.flyck.atlas` and URL scheme `atlas`. It has its own native projects and installs alongside Chat Bench.

## Run from the Flyck workspace

Install dependencies with `bun install` at the repository root. With the Flyck workspace plugins built, run these commands from this directory.

```sh
bun run registry tailwind
bun run setup
bun run ios # or bun run android
```

Choose Atlas in the development server picker. To compare StyleX, stop the bundler, run `bun run registry stylex` and restart with `bun run start`. Reload both devices. The home screen shows the active engine. The install script defaults to Tailwind. Re-run the registry command after editing registry sources. The app copies the selected catalog and fixtures into ignored `src/generated/registry-lab`. Edit the originals under `registry/`.

- **Try offline chat** streams scripted Markdown. Plan a weekend, show code or attach sample palette metadata. No files are read or uploaded.
- **Chat with Qwen** streams real replies from the development machine. See below. Chat sessions are in memory and end on leaving the conversation.
- **Browse components** indexes all 88 families across 16 interface scenes, eight AI scenes and the offline chat. Search for “code block” and open Workspace to try the file tree and code block. The examples demonstrate UI state. Approvals, sample commands and file previews never execute tools.
- Use the theme and animation controls on the home screen to compare Zinc themes and pause or resume the native Lottie pulse.

## Local model

Install Ollama on the host. Start a loopback server in a separate terminal, then pull the model from another terminal.

```sh
OLLAMA_HOST=127.0.0.1:11439 ollama serve
```

```sh
OLLAMA_HOST=127.0.0.1:11439 ollama pull qwen2.5:0.5b
adb reverse tcp:11439 tcp:11439 # Android only, select the emulator with -s if needed
```

The iOS simulator shares host loopback. Atlas sends the active conversation text to this local server only in Qwen mode. No credentials are needed. This setup targets debug emulators and simulators. A physical iPhone cannot reach the development machine this way. To disconnect Android, run `adb reverse --remove tcp:11439`.

## Checks

Run `bun run typecheck` after staging each engine and `bun test provider.test.ts` for the stream protocol. On each platform, switch themes, pause and resume the pulse, interrupt a weekend reply with Stop and use Retry. Return to the gallery and reopen a dismissed dialog. Check that the first line stays below the header and the composer stays above the keyboard.
