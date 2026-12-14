import { useMemo } from "react";
import { List } from "@flyck/ui";
import { Text } from "nitro-ui-renderer";
import { useScaledFontSize } from "flyck/kit";
import { Copy } from "./ai-common";
import { Stack } from "./layout";
import { useColors } from "./theme";

export interface LogLine {
  id: string;
  text: string;
}

// Render text only. Drop ANSI color/cursor instructions, OSC payloads,
// remaining controls and directional overrides. Never emulate a shell.
function plainLine(value: string) {
  const bounded = value.slice(0, 4096);
  /* oxlint-disable no-control-regex -- Remove control codes before displaying terminal output. */
  const text = bounded
    .replace(/(?:\u001b\]|\u009d)[^\u0007\u001b\u009c]*(?:\u0007|\u001b\\|\u009c|$)/gu, "")
    .replace(/(?:\u001b\[|\u009b)[0-?]*[ -/]*[@-~]/gu, "")
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/gu, "");
  /* oxlint-enable no-control-regex */
  return text + (value.length > bounded.length ? "…" : "");
}

export function Terminal({
  lines,
  height = 280,
  maxLines = 500,
}: {
  lines: readonly LogLine[];
  height?: number;
  maxLines?: number;
}) {
  const colors = useColors();
  const scaled = useScaledFontSize();
  const count = Number.isFinite(maxLines) ? Math.max(1, Math.min(2000, Math.floor(maxLines))) : 500;
  const history = useMemo(() => lines.slice(-count), [lines, count]);
  const fontSize = scaled(14);
  const lineHeight = scaled(20);
  const presentation = useMemo(
    () => [fontSize, lineHeight, colors.foreground],
    [fontSize, lineHeight, colors.foreground],
  );
  return (
    <Stack layout={{ padding: 12 }} style={{ background: colors.muted, cornerRadius: 10 }}>
      <Copy muted>{`Output · last ${history.length} of ${lines.length} lines`}</Copy>
      <List<LogLine>
        layout={{ flex: 0, height, minHeight: height, maxHeight: height }}
        data={history}
        keyExtractor={(line) => line.id}
        extraData={presentation}
        renderItem={({ item }) => (
          <Text iosRenderer="label" key={item.id} fontSize={fontSize} lineHeight={lineHeight} color={colors.foreground}>
            {plainLine(item.text)}
          </Text>
        )}
      />
    </Stack>
  );
}
