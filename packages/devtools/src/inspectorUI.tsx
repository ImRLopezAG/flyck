import { AccessibleView } from "flyck/kit";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { View, Text, TapGestureRecognizer } from "nitro-ui-renderer";

export const c = {
  bg: 0x191c24ff,
  bar: 0x222631ff,
  top: 0x101115ff,
  rule: 0x323746ff,
  ink: 0xf0f1f5ff,
  dim: 0xa6afc2ff,
  soft: 0x848fa6ff,
  purple: 0xbaafffff,
  orange: 0xff9c54ff,
  green: 0x60df9dff,
  red: 0xff8f89ff,
  blue: 0x89c6ffff,
  selected: 0x303646ff,
};
export function Label({
  children,
  color = c.ink,
  size = 13,
  bold = false,
  wrap = false,
}: {
  children: string;
  color?: number;
  size?: number;
  bold?: boolean;
  wrap?: boolean;
}) {
  const props = { fontSize: size, color, fontWeight: bold ? ("semibold" as const) : ("regular" as const) };
  return wrap ? (
    <Text key="wrapped" {...props} iosRenderer="label">
      {children}
    </Text>
  ) : (
    <Text key="single" {...props} iosRenderer="core-text" numberOfLines={1}>
      {children}
    </Text>
  );
}
export function Rule() {
  return <View layout={{ height: 1 }} style={{ background: c.rule }} />;
}
export function Dot({ color }: { color: number }) {
  return <View layout={{ width: 8, height: 8 }} style={{ cornerRadius: 4, background: color }} />;
}
export function Press({
  onTap,
  children,
  accessibleName,
}: {
  onTap: () => void;
  children: ReactNode;
  accessibleName?: string;
}) {
  const action = useRef(onTap);
  action.current = onTap;
  const gestures = useMemo(() => {
    const tap = new TapGestureRecognizer();
    tap.onTap = () => action.current();
    return [tap];
  }, []);
  if (accessibleName) {
    return (
      <AccessibleView accessibilityRole="button" accessibilityLabel={accessibleName} gestureRecognizers={gestures}>
        {children}
      </AccessibleView>
    );
  }
  return <View gestureRecognizers={gestures}>{children}</View>;
}
export function Section({ title, hint }: { title: string; hint?: string }) {
  return (
    <View
      layout={{
        height: 32,
        paddingHorizontal: 14,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
      }}
      style={{ background: c.bar }}
    >
      <Label size={12} bold>
        {title}
      </Label>
      {hint ? (
        <Label size={11} color={c.dim}>
          {hint}
        </Label>
      ) : null}
    </View>
  );
}
export function Field({ name, value, color = c.purple }: { name: string; value: string; color?: number }) {
  return (
    <View layout={{ flexDirection: "row", gap: 10, paddingVertical: 4, alignItems: "flex-start" }}>
      <View layout={{ flex: 2 }}>
        <Label color={c.dim} size={12} wrap>
          {name}
        </Label>
      </View>
      <View layout={{ flex: 3, alignItems: "flex-end" }}>
        <Label size={12} color={color} wrap>
          {value}
        </Label>
      </View>
    </View>
  );
}
export function Tree({
  name,
  value,
  depth = 0,
  initial = false,
}: {
  name: string;
  value: unknown;
  depth?: number;
  initial?: boolean;
}) {
  const [open, setOpen] = useState(initial);
  if (value === null || typeof value !== "object") {
    const literal = typeof value === "string" ? JSON.stringify(value) : String(value);
    const swatch =
      typeof value === "string" && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value)
        ? parseInt(value.slice(1) + (value.length === 7 ? "ff" : ""), 16)
        : undefined;
    return (
      <View layout={{ flexDirection: "row", gap: 6, paddingVertical: 3, alignItems: "flex-start" }}>
        <View layout={{ maxWidth: "44%" }}>
          <Label size={12} color={c.dim} wrap>
            {name}
          </Label>
        </View>
        {swatch !== undefined ? (
          <View layout={{ width: 12, height: 12, marginTop: 2 }} style={{ background: swatch, cornerRadius: 3 }} />
        ) : null}
        <View layout={{ flex: 1 }}>
          <Label
            size={12}
            color={typeof value === "number" ? c.orange : typeof value === "boolean" ? c.blue : c.purple}
            wrap
          >
            {literal}
          </Label>
        </View>
      </View>
    );
  }
  const entries = Object.entries(value);
  return (
    <>
      <Press onTap={() => setOpen(!open)}>
        <View layout={{ height: 32, flexDirection: "row", gap: 7, alignItems: "center" }}>
          <Label color={c.dim}>{open ? "▾" : "▸"}</Label>
          <Label size={13} bold>
            {name}
          </Label>
          <Label color={c.soft} size={11}>
            {entries.length + " " + (entries.length === 1 ? "item" : "items")}
          </Label>
        </View>
      </Press>
      {open && depth < 8 ? (
        <View layout={{ flexDirection: "row", paddingLeft: 5, gap: 10 }}>
          <View layout={{ width: 1 }} style={{ background: c.rule }} />
          <View layout={{ flex: 1 }}>
            {entries.map(([key, v]) => (
              <Tree key={key} name={key} value={v} depth={depth + 1} />
            ))}
          </View>
        </View>
      ) : null}
    </>
  );
}
export function Control({
  label,
  onTap,
  active = false,
  kind = "row",
  hint,
  icon,
}: {
  label: string;
  onTap: () => void;
  active?: boolean;
  kind?: "row" | "tab" | "segment" | "head";
  hint?: string;
  icon?: string;
}) {
  const accessibleName = [label, hint, active && "Selected"].filter(Boolean).join(", ");
  if (kind === "row")
    return (
      <Press onTap={onTap} accessibleName={accessibleName}>
        <View
          layout={{ paddingHorizontal: 14, height: 44, flexDirection: "row", gap: 10, alignItems: "center" }}
          style={{ background: active ? c.selected : c.bg }}
        >
          {icon ? (
            <Label color={active ? c.orange : c.dim} size={16}>
              {icon}
            </Label>
          ) : null}
          <View layout={{ flex: 1 }}>
            <Label color={active ? c.orange : c.ink}>{label}</Label>
          </View>
          {hint ? (
            <Label color={c.purple} size={12}>
              {hint}
            </Label>
          ) : null}
          <Label size={18} color={c.soft}>
            ›
          </Label>
        </View>
        <Rule />
      </Press>
    );
  const segment = kind === "segment";
  return (
    <Press onTap={onTap} accessibleName={accessibleName}>
      <View
        layout={{
          height: segment ? 35 : 42,
          justifyContent: "center",
          alignItems: "center",
          paddingHorizontal: kind === "head" ? 9 : 2,
        }}
      >
        <View
          layout={{
            justifyContent: "center",
            alignItems: "center",
            height: segment ? 29 : 38,
            width: segment ? "100%" : undefined,
          }}
          style={{ background: segment && active ? c.selected : 0x00000000, cornerRadius: 5 }}
        >
          <Label size={kind === "head" && icon ? 21 : segment ? 12 : 13} color={active ? c.ink : c.dim} bold>
            {icon ?? label}
          </Label>
        </View>
        {kind === "tab" ? (
          <View layout={{ height: 2, width: "100%" }} style={{ background: active ? c.orange : 0x00000000 }} />
        ) : null}
      </View>
    </Press>
  );
}
