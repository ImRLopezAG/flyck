import { useState } from "react";
import { ListItem } from "@flyck/ui";
import { View } from "nitro-ui-renderer";
import { useColors } from "./theme";

export interface SwitchProps {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  accessibilityLabel: string;
  size?: "default" | "sm";
}

export function Switch({
  checked,
  defaultChecked = false,
  onCheckedChange,
  disabled,
  accessibilityLabel,
  size,
}: SwitchProps) {
  const c = useColors();
  const [local, setLocal] = useState(defaultChecked);
  const value = checked ?? local;
  const small = size === "sm";
  const thumb = small ? 12 : 16;
  return (
    <ListItem
      title=""
      accessibilityLabel={disabled ? accessibilityLabel + ", Disabled" : accessibilityLabel}
      accessibilityState={value ? "checked" : "unchecked"}
      onPress={
        disabled
          ? undefined
          : () => {
              if (checked === undefined) setLocal(!value);
              onCheckedChange?.(!value);
            }
      }
      layout={{ alignSelf: "flex-start", minWidth: 44, minHeight: 44, paddingHorizontal: 0, paddingVertical: 0 }}
      field={
        <View
          isUserInteractionEnabled={false}
          layout={{
            alignSelf: "center",
            width: small ? 24 : 32,
            height: small ? 14 : 18.4,
            paddingHorizontal: 1,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: value ? "flex-end" : "flex-start",
          }}
          style={{
            background: value ? c.primary : c.dark ? "#ffffff1f" : c.input,
            cornerRadius: 99,
            opacity: disabled ? 0.5 : 1,
            boxShadow: [{ offsetX: 0, offsetY: 1, blurRadius: 2, color: "#0000000d" }],
          }}
        >
          <View
            layout={{ width: thumb, height: thumb }}
            style={{
              cornerRadius: thumb / 2,
              background: c.dark ? (value ? c.primaryForeground : c.foreground) : c.background,
            }}
          />
        </View>
      }
    />
  );
}
