import { Copy, Disclosure } from "./ai-common";
import { Stack } from "./layout";

export type ToolData = {
  name: string;
  status: "partial" | "running" | "result" | "failed" | "cancelled";
  input?: string;
  output?: string;
};

const statusLabels = {
  partial: "Receiving input",
  running: "Running",
  result: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

function preview(text: string) {
  const plain = text.slice(0, 8192).replace(/[\p{Cf}]/gu, "");
  return text.length > plain.length ? plain + "…" : plain;
}

/** Display-only. Feed public summaries, never tool implementations or credentials. */
export function Tool({ tool }: { tool: ToolData }) {
  if (typeof tool.name !== "string" || !Object.hasOwn(statusLabels, tool.status)) {
    return <Copy>Unknown tool activity</Copy>;
  }
  return (
    <Disclosure title={`${preview(tool.name.slice(0, 128))} · ${statusLabels[tool.status]}`}>
      <Stack>
        {typeof tool.input === "string" && (
          <>
            <Copy muted>Input</Copy>
            <Copy>{preview(tool.input)}</Copy>
          </>
        )}
        {typeof tool.output === "string" && (
          <>
            <Copy muted>{tool.status === "failed" ? "Error" : "Output"}</Copy>
            <Copy>{preview(tool.output)}</Copy>
          </>
        )}
      </Stack>
    </Disclosure>
  );
}
