import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useEffect,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { ScrollView, useAdaptiveLayout } from "@flyck/ui";
import { ScrollViewContent, Text, View, useSafeAreaInsets, type ViewProps } from "nitro-ui-renderer";
import { useScaledFontSize } from "flyck/kit";
import { Button } from "./button";
import { Stack } from "./layout";
import { Sheet, SheetContent } from "./sheet";
import { useColors } from "./theme";

type State = {
  isMobile: boolean;
  open: boolean;
  setOpen: (value: boolean) => void;
  openMobile: boolean;
  setOpenMobile: (value: boolean) => void;
  toggleSidebar: () => void;
};

const SidebarContext = createContext<State | null>(null);

export function useSidebar() {
  const state = useContext(SidebarContext);
  if (!state) throw new Error("Sidebar slots require a SidebarProvider");
  return state;
}

export interface SidebarProviderProps {
  children: ReactNode;
  defaultOpen?: boolean;
  defaultOpenMobile?: boolean;
  open?: boolean;
  onOpenChange?: (value: boolean) => void;
}

/** Place Sidebar and SidebarInset directly under the full-screen provider. */
export function SidebarProvider({
  children,
  defaultOpen = true,
  defaultOpenMobile = false,
  open: controlled,
  onOpenChange,
}: SidebarProviderProps) {
  const { expanded } = useAdaptiveLayout(384);
  const [internal, setInternal] = useState(defaultOpen);
  const [openMobile, setOpenMobile] = useState(defaultOpenMobile);
  const open = controlled ?? internal;
  useEffect(() => {
    if (expanded) setOpenMobile(false);
  }, [expanded]);
  function setOpen(value: boolean) {
    if (controlled === undefined) setInternal(value);
    onOpenChange?.(value);
  }
  function toggleSidebar() {
    if (expanded) setOpen(!open);
    else setOpenMobile(!openMobile);
  }
  // Paint the mobile drawer after the inset so the underlying content cannot intercept taps.
  const slots = Children.toArray(children);
  const isPanel = (node: ReactNode) => isValidElement(node) && node.type === Sidebar;
  return (
    <SidebarContext.Provider value={{ open, setOpen, openMobile, setOpenMobile, isMobile: !expanded, toggleSidebar }}>
      <View layout={{ flex: 1, flexDirection: "row" }}>
        {expanded ? slots : [...slots.filter((node) => !isPanel(node)), ...slots.filter(isPanel)]}
      </View>
    </SidebarContext.Provider>
  );
}

export function Sidebar({ children }: { children: ReactNode }) {
  const { isMobile, open, openMobile, setOpenMobile } = useSidebar();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  if (isMobile)
    return (
      <Sheet open={openMobile} onOpenChange={setOpenMobile}>
        <SheetContent side="left">
          <Stack layout={{ gap: 0, paddingTop: 44 }} style={{ background: colors.sidebar }}>
            {children}
          </Stack>
        </SheetContent>
      </Sheet>
    );
  if (!open) return null;
  return (
    <>
      <Stack
        layout={{
          width: 256 + insets.left,
          paddingLeft: insets.left,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          gap: 0,
        }}
        style={{ background: colors.sidebar }}
      >
        {children}
      </Stack>
      <View layout={{ width: 1 }} style={{ background: colors.sidebarBorder }} />
    </>
  );
}

export function SidebarInset({ layout, style, ...props }: ViewProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { isMobile, open } = useSidebar();
  return (
    <Stack
      {...props}
      layout={{
        flex: 1,
        minWidth: 0,
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
        paddingLeft: isMobile || !open ? insets.left : 0,
        paddingRight: insets.right,
        ...layout,
      }}
      style={{ background: colors.background, ...style }}
    />
  );
}

export function SidebarTrigger() {
  const colors = useColors();
  const { toggleSidebar, isMobile, open, openMobile } = useSidebar();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      accessibilityLabel={(isMobile ? openMobile : open) ? "Close sidebar" : "Open sidebar"}
      onPress={toggleSidebar}
    >
      <View
        layout={{ width: 15, height: 14, borderWidth: 1.5 }}
        style={{ borderColor: colors.foreground, cornerRadius: 3 }}
      >
        <View layout={{ width: 1.5, marginLeft: 3, flex: 1 }} style={{ background: colors.foreground }} />
      </View>
    </Button>
  );
}

export function SidebarContent({ children }: { children: ReactNode }) {
  const { isMobile } = useSidebar();
  if (isMobile) return <Stack>{children}</Stack>; // SheetContent already scrolls.
  return (
    <ScrollView layout={{ flex: 1 }} contentInsetAdjustmentBehavior="never" keyboardDismissMode="onDrag">
      <ScrollViewContent layout={{ flexDirection: "column", gap: 8 }}>{children}</ScrollViewContent>
    </ScrollView>
  );
}

export function SidebarHeader({ layout, ...props }: ViewProps) {
  return <Stack layout={{ padding: 8, ...layout }} {...props} />;
}
export const SidebarFooter = SidebarHeader;

export function SidebarGroup({ layout, ...props }: ViewProps) {
  return <Stack layout={{ gap: 0, padding: 8, ...layout }} {...props} />;
}

export const SidebarGroupContent = View;

export function SidebarGroupLabel({ children }: { children: string }) {
  const colors = useColors();
  const scaled = useScaledFontSize();
  return (
    <Text
      layout={{ padding: 8 }}
      fontSize={scaled(12)}
      lineHeight={scaled(16)}
      fontWeight="medium"
      color={colors.mutedForeground}
    >
      {children}
    </Text>
  );
}

export function SidebarMenu({ layout, ...props }: ViewProps) {
  return <Stack layout={{ gap: 4, ...layout }} {...props} />;
}
export const SidebarMenuItem = View;

export function SidebarMenuButton({
  isActive = false,
  onPress,
  style,
  layout,
  ...props
}: ComponentProps<typeof Button> & { isActive?: boolean }) {
  const colors = useColors();
  const { isMobile, setOpenMobile } = useSidebar();
  return (
    <Button
      size="sm"
      variant="ghost"
      selected={isActive}
      {...props}
      color={isActive ? colors.sidebarAccentForeground : colors.sidebarForeground}
      layout={{ justifyContent: "flex-start", paddingHorizontal: 8, width: "100%", ...layout }}
      style={{ ...(isActive ? { background: colors.sidebarAccent } : {}), ...style }}
      onPress={() => {
        if (isMobile) setOpenMobile(false);
        onPress?.();
      }}
    />
  );
}
