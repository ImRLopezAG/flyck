import { useMemo } from "react";
import { createFileRoute, Link } from "nitro-router";
import { createListDataSource, List, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { Text } from "../../components/Text";
import { loads } from "../../dataLab";

const ROW = { marginTop: 8, paddingVertical: 10, paddingHorizontal: 14 } as const;
const ROW_STYLE = { background: 0x2f6fedff, cornerRadius: 10 } as const;

type Rows = { link: { label: string; to: string; preload: "intent" | "viewport" | false } };

const rows: Rows["link"][] = [
  { label: "Fast 100 ms (intent)", to: "/data/fast", preload: "intent" },
  { label: "Slow 2 s (intent)", to: "/data/slow", preload: "intent" },
  { label: "Slow 2 s (no preload)", to: "/data/slow", preload: false },
  { label: "Always wait 2 s", to: "/data/wait", preload: false },
  { label: "Fails while waiting", to: "/data/fail", preload: false },
  ...Array.from({ length: 24 }, (_, index) => ({
    label: `Row ${index + 1} (viewport)`,
    to: `/data/row/${index + 1}`,
    preload: "viewport" as const,
  })),
];

export const Route = createFileRoute("/data/")({
  screen: { title: "Data lab" },
  component: function DataLab() {
    const insets = useSafeAreaInsets();
    const source = useMemo(() => {
      const created = createListDataSource<Rows>();
      created.replaceData(rows.map((row) => ({ key: row.label, type: "link" as const, data: row })));
      return created;
    }, []);
    return (
      <View layout={{ flex: 1 }}>
        <Text>{`loads ${JSON.stringify(loads)}`}</Text>
        <List
          layout={{ flex: 1 }}
          dataSource={source}
          contentPadding={{ top: insets.top + 8, left: 16, right: 16, bottom: 16 }}
          renderers={{
            link: ({ item }) => (
              <Link to={item.data.to as never} preload={item.data.preload} layout={ROW} style={ROW_STYLE}>
                <Text color={0xffffffff}>{item.data.label}</Text>
              </Link>
            ),
          }}
        />
      </View>
    );
  },
});
