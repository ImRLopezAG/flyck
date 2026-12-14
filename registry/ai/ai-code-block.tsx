import { useState, type ReactNode } from "react";
import { Text } from "nitro-ui-renderer";
import { useScaledFontSize } from "flyck/kit";
import { Button } from "./button";
import { Input } from "./input";
import { Row, Stack } from "./layout";
import { useColors } from "./theme";

export function CodeBlock({
  code,
  language,
  streaming,
  highlight,
  onCopy,
}: {
  code: string;
  language?: string;
  /** True until the closing fence arrives. */
  streaming?: boolean;
  highlight?: (code: string, language?: string) => ReactNode;
  /** Bind to clipboard.set from flyck/device when the clipboard module is installed. */
  onCopy?: (original: string) => void;
}) {
  const colors = useColors();
  const scaled = useScaledFontSize();
  // Nitro Text wraps within the bubble but has no selectable spans. Offer
  // accessible line selection without making generated text editable.
  const [range, setRange] = useState<[string, string]>();
  const lines = onCopy && range && !streaming ? code.split("\n") : undefined;
  const start = Number(range?.[0]);
  const end = Number(range?.[1]);
  const valid =
    lines &&
    Number.isSafeInteger(start) &&
    Number.isSafeInteger(end) &&
    start >= 1 &&
    start <= end &&
    end <= lines.length;
  const selected = lines ? (valid ? lines.slice(start - 1, end).join("\n") : undefined) : code;
  return (
    <Stack
      layout={{ padding: 12, maxWidth: "100%", overflow: "hidden" }}
      style={{ background: colors.muted, cornerRadius: 10 }}
    >
      <Row layout={{ flexWrap: "wrap" }}>
        <Text iosRenderer="label" layout={{ flex: 1 }} color={colors.mutedForeground} fontSize={scaled(12)}>
          {language || "Code"}
        </Text>
        {onCopy && !streaming && (
          <Button size="sm" variant="ghost" onPress={() => setRange(range ? undefined : ["1", "1"])}>
            {range ? "All lines" : "Select lines"}
          </Button>
        )}
        {onCopy && (
          <Button
            size="sm"
            variant="outline"
            accessibilityLabel={lines ? "Copy selected lines" : "Copy original code"}
            disabled={selected === undefined}
            onPress={() => {
              if (selected !== undefined) onCopy(selected);
            }}
          >
            Copy
          </Button>
        )}
      </Row>
      {range && lines && (
        <Row>
          <Input
            layout={{ flex: 1 }}
            value={range[0]}
            accessibilityLabel="First line"
            onChangeText={(value) => setRange([value, range[1]])}
          />
          <Input
            layout={{ flex: 1 }}
            value={range[1]}
            accessibilityLabel="Last line"
            onChangeText={(value) => setRange([range[0], value])}
          />
          <Text iosRenderer="label" color={colors.foreground} fontSize={scaled(12)}>{`of ${lines.length}`}</Text>
        </Row>
      )}
      {!lines && !streaming && highlight ? (
        highlight(code, language)
      ) : (
        <Text
          iosRenderer="label"
          layout={{ maxWidth: "100%" }}
          color={colors.foreground}
          fontSize={scaled(14)}
          lineHeight={scaled(20)}
        >
          {selected ?? "Choose a valid range."}
        </Text>
      )}
    </Stack>
  );
}
