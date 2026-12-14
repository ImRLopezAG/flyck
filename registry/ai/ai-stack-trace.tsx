import { CodeBlock } from "./ai-code-block";
import { Disclosure } from "./ai-common";

export interface StackFrame {
  id: string;
  line?: number;
  column?: number;
}

// Never interpolate raw exception text, paths, arguments or frame IDs. Only
// application-owned labels from a separate allowlist may name a frame.
function formatFrame(frame: StackFrame, index: number, labels?: ReadonlyMap<string, string>) {
  const name = labels?.get(frame.id) ?? "[redacted]";
  const line = frame.line;
  const column = frame.column;
  let location = "";
  if (line !== undefined && Number.isSafeInteger(line) && line > 0) {
    location = `:${line}`;
    if (column !== undefined && Number.isSafeInteger(column) && column >= 0) location += `:${column}`;
  }
  return `#${index + 1} ${name}${location}`;
}

export function StackTrace({
  frames,
  publicLabels,
}: {
  frames: readonly StackFrame[];
  publicLabels?: ReadonlyMap<string, string>;
}) {
  return (
    <Disclosure title={`Stack trace (${frames.length})`}>
      <CodeBlock
        code={
          frames
            .slice(0, 100)
            .map((frame, index) => formatFrame(frame, index, publicLabels))
            .join("\n") + (frames.length > 100 ? "\n… truncated" : "")
        }
      />
    </Disclosure>
  );
}
