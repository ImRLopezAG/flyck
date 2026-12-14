import { Icon } from "@flyck/ui";
import { Motion, motionPresets } from "flyck/motion";
import { useScaledFontSize } from "flyck/kit";
import { Text } from "nitro-ui-renderer";
import { createContext, useContext, useState, type ReactNode } from "react";
import { Button } from "./button";
import { Stack } from "./layout";
import { useColors } from "./theme";

type Props = {
  children: ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
};
const State = createContext<{ open: boolean; toggle: () => void; disabled?: boolean } | null>(null);

export function Collapsible({ children, open, defaultOpen = false, onOpenChange, disabled }: Props) {
  const [local, setLocal] = useState(defaultOpen);
  const expanded = open ?? local;
  function toggle() {
    if (disabled) return;
    if (open === undefined) setLocal(!expanded);
    onOpenChange?.(!expanded);
  }
  return (
    <State.Provider value={{ open: expanded, toggle, disabled }}>
      <Stack layout={{ gap: 0 }}>{children}</Stack>
    </State.Provider>
  );
}

function useCollapsible() {
  const state = useContext(State);
  if (!state) throw new Error("Place disclosure slots inside Collapsible or AccordionItem");
  return state;
}

export function CollapsibleTrigger({ children }: { children: string }) {
  const { open, toggle, disabled } = useCollapsible();
  const colors = useColors();
  const scale = useScaledFontSize();
  return (
    <Button
      variant="ghost"
      layout={{ alignSelf: "stretch", paddingHorizontal: 0, paddingVertical: 16 }}
      onPress={toggle}
      disabled={disabled}
      accessibilityLabel={`${children}, ${open ? "expanded" : "collapsed"}`}
    >
      <Text
        iosRenderer="label"
        layout={{ flex: 1 }}
        fontSize={scale(14)}
        lineHeight={scale(20)}
        fontWeight="medium"
        color={colors.foreground}
      >
        {children}
      </Text>
      <Icon
        icon={open ? { ios: "chevron.up", android: "expand_less" } : { ios: "chevron.down", android: "expand_more" }}
        size={16}
        color={colors.mutedForeground}
      />
    </Button>
  );
}

export function CollapsibleContent({ children }: { children: ReactNode }) {
  const { open } = useCollapsible();
  const colors = useColors();
  const scale = useScaledFontSize();
  return (
    <Motion.View {...motionPresets.fade} present={open} layout={{ flexDirection: "column", paddingBottom: 16 }}>
      {typeof children === "string" ? (
        <Text iosRenderer="label" fontSize={scale(14)} lineHeight={scale(20)} color={colors.foreground}>
          {children}
        </Text>
      ) : (
        children
      )}
    </Motion.View>
  );
}
