import { useState, type ComponentType, type ReactNode } from "react";
import { Text } from "nitro-ui-renderer";
import { useScaledFontSize } from "flyck/kit";
import { Motion, motionPresets } from "flyck/motion";
import { Button } from "./button";
import { Stack } from "./layout";
import { useColors } from "./theme";

export function Copy({ children, muted }: { children: string | string[]; muted?: boolean }) {
  const colors = useColors();
  const scaled = useScaledFontSize();
  return (
    <Text
      iosRenderer="label"
      layout={{ flexShrink: 1 }}
      color={muted ? colors.mutedForeground : colors.foreground}
      fontSize={scaled(muted ? 14 : 16)}
      lineHeight={scaled(muted ? 20 : 24)}
    >
      {children}
    </Text>
  );
}

export function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Stack>
      <Button
        variant="ghost"
        selected={open}
        accessibilityLabel={title + (open ? ", expanded" : ", collapsed")}
        onPress={() => setOpen((value) => !value)}
      >
        {open ? "− " : "+ "}
        {title}
      </Button>
      {open && <Motion.View {...motionPresets.fade}>{children}</Motion.View>}
    </Stack>
  );
}

export type MarkdownRenderer = ComponentType<{ children: string; streaming?: boolean }>;

export function MarkdownView({
  children,
  streaming,
  renderer: Renderer,
}: {
  children: string;
  streaming?: boolean;
  renderer?: MarkdownRenderer;
}) {
  // The default never interprets links, embedded images, HTML or commands.
  return Renderer ? <Renderer streaming={streaming}>{children}</Renderer> : <Copy>{children}</Copy>;
}
