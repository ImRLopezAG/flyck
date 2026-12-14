import { useState } from "react";
import { TextInput, View, useColorScheme } from "nitro-ui-renderer";
import type { ThemeDefinition } from "flyck";
import { c, Control, Label, Press, Section } from "./inspectorUI";

const defaults = {
  light: {
    primary: "#3154CB",
    background: "#EEF1FA",
    card: "#FFFFFF",
    text: "#161A2A",
    border: "#CED4E6",
    notification: "#C42A50",
  },
  dark: {
    primary: "#ABC0FF",
    background: "#101422",
    card: "#20273A",
    text: "#F5F7FF",
    border: "#424D69",
    notification: "#FF829F",
  },
} satisfies ThemeDefinition;

function rgba(hex: string) {
  return Number.parseInt(hex.slice(1) + "ff", 16);
}

function useInputStyle() {
  return { background: useColorScheme() === "dark" ? 0x303646ff : 0xffffffff, cornerRadius: 6 };
}

export function Playground() {
  const [scheme, setScheme] = useState<"light" | "dark">("light");
  const [palette, setPalette] = useState(defaults);
  const [unit, setUnit] = useState(4);
  const [radius, setRadius] = useState(12);
  const [saved, setSaved] = useState(false);
  const [disabled, setDisabled] = useState(false);
  const [caption, setCaption] = useState("Weekend plans");
  const colors = palette[scheme];
  const tokens = { spacing: { sm: unit, md: unit * 2, lg: unit * 4 }, radius: { sm: radius / 2, md: radius } };
  const source =
    'import { defineTheme } from "flyck";\n\nexport default defineTheme(' +
    JSON.stringify({ ...palette, tokens }, null, 2) +
    ");\n";
  const inputStyle = useInputStyle();
  return (
    <>
      <Section title="Playground" hint={scheme} />
      <View layout={{ padding: 14, gap: 10 }}>
        <View layout={{ flexDirection: "row" }}>
          {(["light", "dark"] as const).map((mode) => (
            <View key={mode} layout={{ flex: 1 }}>
              <Control kind="segment" label={mode} active={scheme === mode} onTap={() => setScheme(mode)} />
            </View>
          ))}
        </View>
        <View layout={{ padding: tokens.spacing.lg }} style={{ background: rgba(colors.background) }}>
          <View layout={{ padding: 1 }} style={{ background: rgba(colors.border), cornerRadius: radius + 1 }}>
            <View
              layout={{ padding: tokens.spacing.lg, gap: tokens.spacing.md }}
              style={{ background: rgba(colors.card), cornerRadius: radius }}
            >
              <Label bold size={18} color={rgba(colors.text)} wrap>
                {caption || "Untitled"}
              </Label>
              <Label color={rgba(colors.notification)}>{saved ? "Saved to favorites" : "New invitation"}</Label>
              <Press
                accessibleName={(saved ? "Remove" : "Save") + (disabled ? ", disabled" : "")}
                onTap={() => {
                  if (!disabled) setSaved(!saved);
                }}
              >
                <View
                  layout={{ padding: tokens.spacing.md, minHeight: 44, justifyContent: "center", alignItems: "center" }}
                  style={{
                    background: rgba(disabled ? colors.border : colors.primary),
                    cornerRadius: tokens.radius.sm,
                  }}
                >
                  <Label bold color={rgba(disabled ? colors.text : colors.card)}>
                    {saved ? "Remove" : "Save"}
                  </Label>
                </View>
              </Press>
            </View>
          </View>
        </View>
        <TextInput
          defaultValue={caption}
          placeholder="Card title"
          layout={{ height: 44, padding: 8 }}
          style={inputStyle}
          onTextChanged={(event) => setCaption(event.text)}
        />
        <Control label="Disable button" active={disabled} onTap={() => setDisabled(!disabled)} />
      </View>
      <Section title="Theme" hint="Tap to cycle sizes" />
      <Control label="Spacing unit" hint={String(unit)} onTap={() => setUnit(unit === 8 ? 2 : unit + 2)} />
      <Control label="Corner radius" hint={String(radius)} onTap={() => setRadius(radius === 24 ? 0 : radius + 4)} />
      <View layout={{ padding: 14, gap: 8 }}>
        {(Object.keys(colors) as (keyof typeof colors)[]).map((role) => (
          <ColorField
            key={scheme + role}
            name={role}
            value={colors[role]}
            update={(value) => setPalette({ ...palette, [scheme]: { ...colors, [role]: value } })}
          />
        ))}
      </View>
      <Section title="src/theme.ts" hint="Select All → Copy" />
      <View layout={{ padding: 14, gap: 8 }}>
        <Label color={c.dim} wrap>
          Theme changes replace manual edits below. Copy before leaving.
        </Label>
        <TextInput
          key={source}
          multiline
          defaultValue={source}
          layout={{ height: 240, padding: 10 }}
          style={inputStyle}
        />
      </View>
    </>
  );
}

function ColorField({ name, value, update }: { name: string; value: string; update: (hex: string) => void }) {
  const [invalid, setInvalid] = useState(false);
  return (
    <View layout={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <View layout={{ width: 24, height: 24 }} style={{ background: rgba(value), cornerRadius: 6 }} />
      <View layout={{ flex: 1 }}>
        <Label>{name}</Label>
        {invalid ? <Label color={c.red}>Use #RRGGBB</Label> : null}
      </View>
      <TextInput
        placeholder={name}
        defaultValue={value}
        layout={{ width: 128, height: 44, padding: 8 }}
        style={useInputStyle()}
        onTextChanged={({ text }) => {
          const valid = /^#[\da-f]{6}$/i.test(text);
          setInvalid(!valid);
          if (valid) update(text);
        }}
      />
    </View>
  );
}
