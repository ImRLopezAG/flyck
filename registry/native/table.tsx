import { useAdaptiveLayout } from "@flyck/ui";
import { useAccessibility, useScaledFontSize } from "flyck/kit";
import { Text } from "nitro-ui-renderer";
import { Row, Stack } from "./layout";
import { ScrollArea } from "./scroll-area";
import { useColors } from "./theme";

export interface TableProps<T> {
  columns: readonly { id: string; header: string; cell: (row: T) => string | number; weight?: number }[];
  rows: readonly T[];
  getRowId: (row: T) => string;
  compact?: boolean;
  caption?: string;
  maxHeight?: number;
}
export function Table<T>({ columns, rows, getRowId, compact, caption, maxHeight = 360 }: TableProps<T>) {
  const colors = useColors();
  const scale = useScaledFontSize();
  const { width } = useAdaptiveLayout();
  const { screenReader } = useAccessibility();
  const narrow = screenReader || (compact ?? width < columns.length * 120);
  return (
    <Stack
      layout={{ borderWidth: 1, overflow: "hidden", gap: 0 }}
      style={{ cornerRadius: 8, borderColor: colors.border }}
    >
      {caption && (
        <Text iosRenderer="label" layout={{ padding: 12 }} fontSize={scale(14)} color={colors.mutedForeground}>
          {caption}
        </Text>
      )}
      <ScrollArea layout={{ maxHeight }}>
        {!narrow && (
          <Row layout={{ padding: 10 }} style={{ background: colors.muted }}>
            {columns.map((col) => (
              <Text
                iosRenderer="label"
                key={col.id}
                layout={{ flex: col.weight ?? 1 }}
                fontWeight="medium"
                fontSize={scale(14)}
                color={colors.foreground}
              >
                {col.header}
              </Text>
            ))}
          </Row>
        )}
        {rows.map((row) => (
          <Stack key={getRowId(row)} layout={{ flexDirection: narrow ? "column" : "row", padding: 10 }}>
            {columns.map((col) => (
              <Text
                iosRenderer="label"
                key={col.id}
                layout={narrow ? {} : { flex: col.weight ?? 1 }}
                fontSize={scale(14)}
                color={colors.foreground}
              >
                {narrow ? `${col.header}: ${col.cell(row)}` : String(col.cell(row))}
              </Text>
            ))}
          </Stack>
        ))}
        {!rows.length && (
          <Text iosRenderer="label" layout={{ padding: 12 }} fontSize={scale(14)} color={colors.mutedForeground}>
            No results
          </Text>
        )}
      </ScrollArea>
    </Stack>
  );
}
