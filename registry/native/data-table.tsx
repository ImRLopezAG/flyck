import { useMemo, useState, type ReactNode } from "react";
import { List, useAdaptiveLayout } from "@flyck/ui";
import { Text, View, type ViewProps } from "nitro-ui-renderer";
import { useScaledFontSize } from "flyck/kit";
import { Button } from "./button";
import { Row, Stack } from "./layout";
import { useColors } from "./theme";
import { nextSort, sortedRows, type TableSort } from "./table-sort";

export type { TableSort } from "./table-sort";

export interface ColumnDef<T> {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  compare?: (a: T, b: T) => number;
}
export interface DataTableProps<T> {
  data: readonly T[];
  columns: readonly ColumnDef<T>[];
  getRowId: (row: T) => string;
  height?: number;
  /** Set explicitly when embedded in a narrow pane of a wide window. */
  compact?: boolean;
  sorting?: TableSort;
  onSortingChange?: (sort: TableSort | undefined) => void;
  empty?: ReactNode;
}

export function Table({ layout, style, ...props }: ViewProps) {
  const colors = useColors();
  return (
    <Stack
      {...props}
      layout={{ gap: 0, borderWidth: 1, overflow: "hidden", ...layout }}
      style={{ borderColor: colors.border, cornerRadius: 8, background: colors.background, ...style }}
    />
  );
}

export function TableHeader({ layout, ...props }: ViewProps) {
  return <Stack {...props} layout={{ gap: 0, ...layout }} />;
}

export const TableBody = TableHeader;

export function TableHead({ children, layout, ...props }: ViewProps) {
  const colors = useColors();
  const scaled = useScaledFontSize();
  return (
    <View {...props} layout={{ flex: 1, minWidth: 0, ...layout }}>
      {typeof children === "string" ? (
        <Text
          iosRenderer="label"
          layout={{ padding: 8 }}
          fontSize={scaled(14)}
          fontWeight="medium"
          color={colors.foreground}
        >
          {children}
        </Text>
      ) : (
        children
      )}
    </View>
  );
}

export function TableRow({ layout, ...props }: ViewProps) {
  return <Row {...props} layout={{ gap: 0, minHeight: 40, ...layout }} />;
}

export function TableCell({ children, layout, ...props }: ViewProps) {
  const colors = useColors();
  const scaled = useScaledFontSize();
  return (
    <View {...props} layout={{ flex: 1, minWidth: 0, padding: 8, ...layout }}>
      {typeof children === "string" || typeof children === "number" ? (
        <Text iosRenderer="label" color={colors.foreground} fontSize={scaled(14)} lineHeight={scaled(20)}>
          {String(children)}
        </Text>
      ) : (
        children
      )}
    </View>
  );
}

function Divider() {
  const colors = useColors();
  return <View layout={{ height: 1 }} style={{ background: colors.border }} />;
}

export function DataTable<T>(props: DataTableProps<T>) {
  const { data, columns, getRowId, height = 360, empty = "No results." } = props;
  const { expanded } = useAdaptiveLayout(Math.max(240, columns.length * 64));
  const compact = props.compact ?? !expanded;
  const [internal, setInternal] = useState<TableSort>();
  const sorting = "sorting" in props ? props.sorting : internal;
  const rows = useMemo(() => sortedRows(data, columns, sorting), [data, columns, sorting]);
  const colors = useColors();
  const scaled = useScaledFontSize();
  const presentation = useMemo(() => ({ compact, columns, colors, scaled }), [compact, columns, colors, scaled]);
  const headers = compact ? columns.filter((column) => column.compare) : columns;
  return (
    <Table layout={{ height }}>
      {headers.length > 0 && (
        <TableHeader>
          <TableRow layout={{ flexWrap: "wrap" }}>
            {headers.map(({ id, header, compare }) => {
              const active = sorting?.id === id;
              return (
                <TableHead key={id} layout={compact ? { flex: 0 } : {}}>
                  {compare ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      selected={active}
                      layout={{ justifyContent: "flex-start", paddingHorizontal: 8 }}
                      accessibilityLabel={`Sort by ${header}${active ? (sorting.desc ? ", descending" : ", ascending") : ""}`}
                      onPress={() => {
                        const next = nextSort(sorting, id);
                        if (!("sorting" in props)) setInternal(next);
                        props.onSortingChange?.(next);
                      }}
                    >
                      {`${header} ${active ? (sorting.desc ? "↓" : "↑") : "↕"}`}
                    </Button>
                  ) : (
                    header
                  )}
                </TableHead>
              );
            })}
          </TableRow>
          <Divider />
        </TableHeader>
      )}
      <List<T>
        layout={{ flex: 1 }}
        data={rows}
        keyExtractor={getRowId}
        extraData={presentation}
        ListEmptyComponent={<TableCell layout={{ flex: 0, padding: 24 }}>{empty}</TableCell>}
        ItemSeparatorComponent={Divider}
        renderItem={({ item }) =>
          compact ? (
            <Stack key={getRowId(item)} layout={{ gap: 0, paddingVertical: 4 }}>
              {columns.map((column) => (
                <TableRow key={column.id} layout={{ minHeight: 0 }}>
                  <Text
                    iosRenderer="label"
                    layout={{ width: "36%", padding: 8 }}
                    fontSize={scaled(13)}
                    color={colors.mutedForeground}
                  >
                    {column.header}
                  </Text>
                  <TableCell>{column.cell(item)}</TableCell>
                </TableRow>
              ))}
            </Stack>
          ) : (
            <TableRow key={getRowId(item)}>
              {columns.map((column) => (
                <TableCell key={column.id}>{column.cell(item)}</TableCell>
              ))}
            </TableRow>
          )
        }
      />
    </Table>
  );
}
