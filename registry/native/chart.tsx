import { useMemo, useState } from "react";
import { Slider } from "@flyck/ui";
import { useScaledFontSize } from "flyck/kit";
import { Text, View } from "nitro-ui-renderer";
import { Motion, motionPresets } from "flyck/motion";
import { Row, Stack } from "./layout";
import { useColors } from "./theme";
import { Button } from "./button";
import { Pagination } from "./pagination";
import { Table } from "./table";

export type ChartPoint = { label: string; value: number };
export interface ChartProps {
  label: string;
  data: readonly ChartPoint[];
  onPointChange?: (point: ChartPoint, index: number) => void;
}

// Keep peak magnitude per bucket. The scrubber and table retain every observation.
export function chartBars(data: readonly ChartPoint[]) {
  const stride = Math.max(1, Math.ceil(data.length / 48));
  const bars: number[] = [];
  for (const [i, { value }] of data.entries()) {
    if (!Number.isFinite(value)) throw new RangeError("Chart values must be finite");
    const bucket = Math.floor(i / stride);
    if (bars[bucket] === undefined || Math.abs(value) > Math.abs(bars[bucket]!)) bars[bucket] = value;
  }
  return { bars, stride };
}

export function Chart({ label, data, onPointChange }: ChartProps) {
  const colors = useColors();
  const scale = useScaledFontSize();
  const [index, setIndex] = useState(0);
  const [showTable, setShowTable] = useState(false);
  const current = Math.min(index, data.length - 1);
  const point = data[current];
  const { bars, stride } = useMemo(() => chartBars(data), [data]);
  const offset = Math.floor(current / 48) * 48;
  function select(next: number) {
    if (!Number.isFinite(next)) return;
    const i = Math.max(0, Math.min(data.length - 1, Math.round(next)));
    setIndex(i);
    onPointChange?.(data[i]!, i);
  }
  const extent = Math.max(0, ...bars.map(Math.abs)) || 1;
  const signed = bars.some((value) => value < 0);
  const baseline = signed ? 72 : 0;
  return (
    <Stack
      layout={{ padding: 16, borderWidth: 1 }}
      style={{ background: colors.card, borderColor: colors.border, cornerRadius: 12 }}
    >
      <Text iosRenderer="label" fontWeight="medium" fontSize={scale(16)} color={colors.cardForeground}>
        {label}
      </Text>
      {!point ? (
        <Text iosRenderer="label" fontSize={scale(14)} color={colors.mutedForeground}>
          No data
        </Text>
      ) : (
        <>
          <Row layout={{ height: 144, gap: 2, alignItems: "stretch" }}>
            {bars.map((value, i) => {
              const height = (Math.abs(value) / extent) * (144 - baseline);
              return (
                <View key={i} layout={{ flex: 1 }}>
                  <View
                    layout={{
                      position: "absolute",
                      left: 0,
                      right: 0,
                      bottom: value < 0 ? baseline - height : baseline,
                      height,
                    }}
                    style={{
                      cornerRadius: 2,
                      background: i === Math.floor(current / stride) ? colors.primary : colors.mutedForeground,
                    }}
                  />
                </View>
              );
            })}
          </Row>
          <Text
            iosRenderer="label"
            color={colors.foreground}
            fontSize={scale(14)}
          >{`${point.label}: ${point.value}`}</Text>
          {data.length > 1 && (
            <Slider
              layout={{ minHeight: 44 }}
              min={0}
              max={data.length - 1}
              step={1}
              value={current}
              onChange={select}
            />
          )}
          <Button variant="outline" size="sm" onPress={() => setShowTable(!showTable)}>
            {showTable ? "Hide data" : "Show data"}
          </Button>
          {showTable && (
            <Motion.View {...motionPresets.fade}>
              <Table
                key={offset}
                rows={data.slice(offset, offset + 48).map((point, index) => ({ ...point, index: offset + index }))}
                getRowId={(row) => String(row.index)}
                columns={[
                  { id: "label", header: label, cell: (row) => row.label },
                  { id: "value", header: "Value", cell: (row) => row.value },
                ]}
              />
              {data.length > 48 && (
                <Pagination
                  page={offset / 48 + 1}
                  pageCount={Math.ceil(data.length / 48)}
                  onPageChange={(page) => select((page - 1) * 48)}
                />
              )}
            </Motion.View>
          )}
        </>
      )}
    </Stack>
  );
}
