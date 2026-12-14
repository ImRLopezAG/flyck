import { Motion } from "flyck/motion";
import { useState } from "react";
import { ListItem } from "@flyck/ui";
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
  const width = small ? 24 : 32;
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
        <Motion.View
          animate={{ backgroundColor: value ? c.primary : c.dark ? "#ffffff1f" : c.input }}
          transition={{ duration: 0.16 }}
          isUserInteractionEnabled={false}
          layout={{
            alignSelf: "center",
            width,
            height: small ? 14 : 18.4,
            paddingHorizontal: 1,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "flex-start",
          }}
          style={{
            cornerRadius: 99,
            opacity: disabled ? 0.5 : 1,
            boxShadow: [{ offsetX: 0, offsetY: 1, blurRadius: 2, color: "#0000000d" }],
          }}
        >
          <Motion.View
            animate={{ x: value ? width - thumb - 2 : 0 }}
            transition={{ type: "spring", duration: 0.19, dampingRatio: 0.95 }}
            layout={{ width: thumb, height: thumb }}
            style={{
              cornerRadius: thumb / 2,
              background: c.dark ? (value ? c.primaryForeground : c.foreground) : c.background,
            }}
          />
        </Motion.View>
      }
    />
  );
}
