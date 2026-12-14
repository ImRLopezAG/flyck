# @flyck/markdown

Render a complete message or a growing reply with selectable UIKit and Android text views. No HTML engine, WebView, or remote asset loading.

## Install

Add `@flyck/markdown` as a direct dependency of the app at the same release as Flyck. Run `bunx flyck prepare` and rebuild the native host after adding it. The bare Nitro module ships its Swift package, Android sources and generated bindings. Apps without this dependency do not register the view.

## AI registry integration

The registry component can import this named export directly. Keep one mounted instance per message, keyed by message ID. Supply a string containing the **entire message so far** on each render.

```tsx
import { Markdown } from "@flyck/markdown";

export function AssistantMessage({ text, streaming }: { text: string; streaming: boolean }) {
  return <Markdown streaming={streaming}>{text}</Markdown>;
}
```

`MarkdownProps` has required `children: string` and optional `streaming?: boolean` (default false). Set it to false on completion, error or cancellation to flush the last snapshot immediately. Pass an empty string to clear. Unmounting cancels pending work. No provider, tokenizer or measurement callback is needed. Give the parent a constrained width for wrapping.

## Rendering and limits

- ATX headings, bold, italic, strike, inline code, fenced code (backticks or tildes), single-level quotes, bullet and numbered lines, and pipe tables with a dash separator and 2–24 matching columns. Tables use equal widths. Escaped pipes stay inside their cell.
- Each source line is independent. Empty prose lines collapse. Fenced lines preserve whitespace. Unclosed fences keep their contents in code style and unmatched emphasis stays literal. This is a chat dialect with no multiline emphasis, table alignment, HTML interpretation, image fetching, or syntax highlighting.
- Only explicit HTTP(S) Markdown links with an ASCII host are actionable. Native handlers check the scheme again. Selection is per line or cell. Android prioritizes link taps over selection on lines containing links. Headings expose native accessibility traits where supported.
- Streaming updates share one 16 ms timer per instance. A flush checks the previous snapshot prefix once to detect edits, scans appended input and reuses completed pages of 64 or more lines. Prefix comparison can still cost linear time in the previous snapshot. The parser keeps only the incomplete line and a possible table header provisional. Pending lines over 2,048 UTF-16 units display literally until newline or final reconciliation. Native wrapping still costs work proportional to the changed line. Use app-level output limits for untrusted or very large messages.

After changing the Nitro spec, run `bun run codegen` from this package and commit the generated files. Run `bun run typecheck` and `bun run test` for the package checks.
