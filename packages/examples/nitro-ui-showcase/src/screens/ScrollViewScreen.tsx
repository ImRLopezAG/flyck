import { useMemo, useState } from "react";
import {
  ScrollView,
  ScrollViewContent,
  TapGestureRecognizer,
  View,
  type ContentInsetAdjustmentBehavior,
} from "nitro-ui-renderer";
import { Platform } from "nitro-ui-core";
import { Text } from "../components/Text";

type Mode = "vertical" | "horizontal" | "both";

const modes: Mode[] = ["vertical", "horizontal", "both"];
const insetBehaviors: ContentInsetAdjustmentBehavior[] = ["automatic", "scrollableAxes", "never", "always"];
const colors = ["#e5484d", "#f76b15", "#ffc53d", "#46a758", "#0090ff", "#8e4ec6"];
const tableColumns = ["Name", "Platform", "Axis", "Indicator", "Nested", "Insets", "Notes"];
const columnWidth = 140;

export function ScrollViewScreen() {
  const [mode, setMode] = useState<Mode>("vertical");
  const [showsVerticalIndicator, setShowsVerticalIndicator] = useState(true);
  const [showsHorizontalIndicator, setShowsHorizontalIndicator] = useState(true);
  const [insetBehavior, setInsetBehavior] = useState<ContentInsetAdjustmentBehavior>("automatic");
  const [nestedScrolling, setNestedScrolling] = useState(false);

  const nextInsetBehavior = () => {
    const index = insetBehaviors.indexOf(insetBehavior);
    setInsetBehavior(insetBehaviors[(index + 1) % insetBehaviors.length] ?? "automatic");
  };

  return (
    <View layout={{ flex: 1 }}>
      {/* Above the scroll view, so the settings stay reachable in a half-height sheet. */}
      <View layout={{ padding: 12, gap: 8 }} style={{ background: "rgba(120, 120, 128, 0.12)" }}>
        <View layout={{ flexDirection: "row", gap: 8 }}>
          {modes.map((value) => (
            <Chip key={value} text={value} selected={value === mode} onTap={() => setMode(value)} />
          ))}
        </View>
        <Setting
          name="showsVerticalScrollIndicator"
          value={String(showsVerticalIndicator)}
          onTap={() => setShowsVerticalIndicator((current) => !current)}
        />
        <Setting
          name="showsHorizontalScrollIndicator"
          value={String(showsHorizontalIndicator)}
          onTap={() => setShowsHorizontalIndicator((current) => !current)}
        />
        <Setting
          name="contentInsetAdjustmentBehavior"
          value={insetBehavior}
          note={Platform.OS === "ios" ? undefined : "iOS only"}
          onTap={nextInsetBehavior}
        />
        <Setting
          name="isNestedScrollingEnabled"
          value={String(nestedScrolling)}
          note={Platform.OS === "android" ? "in a sheet" : "Android only"}
          onTap={() => setNestedScrolling((current) => !current)}
        />
      </View>
      <ScrollView
        // Remount when the content changes shape, so each mode starts at the origin.
        key={mode}
        layout={{ flex: 1, flexDirection: mode === "vertical" ? "column" : "row" }}
        showsVerticalScrollIndicator={showsVerticalIndicator}
        showsHorizontalScrollIndicator={showsHorizontalIndicator}
        contentInsetAdjustmentBehavior={insetBehavior}
        isNestedScrollingEnabled={nestedScrolling}
      >
        {mode === "vertical" && <VerticalContent />}
        {mode === "horizontal" && <WideTable />}
        {mode === "both" && <Grid />}
      </ScrollView>
    </View>
  );
}

function VerticalContent() {
  return (
    <ScrollViewContent layout={{ padding: 16, gap: 8 }}>
      {Array.from({ length: 30 }, (_, index) => (
        <View
          key={index}
          layout={{ height: 56, paddingHorizontal: 16, justifyContent: "center" }}
          style={{ background: colors[index % colors.length], cornerRadius: 8 }}
        >
          <Text color="white">{`Row ${index + 1}`}</Text>
        </View>
      ))}
    </ScrollViewContent>
  );
}

// A table wider than the screen, the case from margelo/nitro-ui#904.
function WideTable() {
  return (
    <ScrollViewContent layout={{ flexShrink: 0, width: tableColumns.length * columnWidth + 32, padding: 16 }}>
      <TableRow cells={tableColumns} header />
      {Array.from({ length: 8 }, (_, row) => (
        <TableRow key={row} cells={tableColumns.map((column) => `${column} ${row + 1}`)} />
      ))}
    </ScrollViewContent>
  );
}

function TableRow({ cells, header = false }: { cells: string[]; header?: boolean }) {
  return (
    <View layout={{ flexDirection: "row" }} style={{ background: header ? "rgba(120, 120, 128, 0.24)" : undefined }}>
      {cells.map((cell) => (
        <View key={cell} layout={{ width: columnWidth, padding: 10 }}>
          <Text fontSize={15}>{cell}</Text>
        </View>
      ))}
    </View>
  );
}

function Grid() {
  const columns = 12;
  const rows = 30;
  return (
    <ScrollViewContent layout={{ flexShrink: 0, width: columns * 80 }}>
      {Array.from({ length: rows }, (_, row) => (
        <View key={row} layout={{ flexDirection: "row" }}>
          {Array.from({ length: columns }, (_, column) => (
            <View
              key={column}
              layout={{ width: 80, height: 80, justifyContent: "center", alignItems: "center" }}
              style={{ background: colors[(row + column) % colors.length] }}
            >
              <Text color="white">{`${row},${column}`}</Text>
            </View>
          ))}
        </View>
      ))}
    </ScrollViewContent>
  );
}

function useTap(onTap: () => void) {
  return useMemo(() => {
    const gesture = new TapGestureRecognizer();
    gesture.onTap = onTap;
    return [gesture];
  }, [onTap]);
}

function Chip({ text, selected, onTap }: { text: string; selected: boolean; onTap: () => void }) {
  const gestures = useTap(onTap);
  return (
    <Text
      // Unselected chips keep Text's light and dark mode color.
      {...(selected ? { color: "white" } : {})}
      layout={{ paddingHorizontal: 12, paddingVertical: 6 }}
      style={{ background: selected ? "#0090ff" : "rgba(120, 120, 128, 0.16)", cornerRadius: 14 }}
      gestureRecognizers={gestures}
    >
      {text}
    </Text>
  );
}

function Setting({ name, value, note, onTap }: { name: string; value: string; note?: string; onTap: () => void }) {
  const gestures = useTap(onTap);
  return (
    <View
      layout={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 6 }}
      gestureRecognizers={gestures}
    >
      <Text fontSize={14} layout={{ flexShrink: 1 }}>
        {note === undefined ? name : `${name} (${note})`}
      </Text>
      <Text fontSize={14} color="#0090ff">
        {value}
      </Text>
    </View>
  );
}
