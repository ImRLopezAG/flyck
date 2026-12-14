import { Icon, toast as nativeToast, type ToastAction } from "@flyck/ui";
import { useScaledFontSize, useToast as useNativeToast } from "flyck/kit";
import { Text } from "nitro-ui-renderer";
import { Button } from "./button";
import { Row, Stack } from "./layout";
import { ThemeProvider, useColors, useResolvedTheme } from "./theme";

export type ToastProps = {
  title: string;
  description?: string;
  action?: ToastAction;
  variant?: "default" | "destructive";
  duration?: number | "infinite";
};

export function Toast({
  title,
  description,
  action,
  variant,
  dismiss,
}: ToastProps & {
  dismiss: () => void;
}) {
  const colors = useColors();
  const scale = useScaledFontSize();
  const destructive = variant === "destructive";
  const foreground = destructive ? "#ffffff" : colors.foreground;
  return (
    <Row
      layout={{ borderWidth: 1, padding: 16, paddingRight: 24, gap: 8, flexWrap: "wrap" }}
      style={{
        background: destructive ? colors.destructive : colors.background,
        borderColor: destructive ? colors.destructive : colors.border,
        cornerRadius: 8,
        boxShadow: [
          { offsetX: 0, offsetY: 10, blurRadius: 15, spreadDistance: -3, color: "#0000001a" },
          { offsetX: 0, offsetY: 4, blurRadius: 6, spreadDistance: -4, color: "#0000001a" },
        ],
      }}
    >
      <Stack layout={{ flexGrow: 1, flexShrink: 1, minWidth: "45%", gap: 4 }}>
        <Text iosRenderer="label" fontWeight="semibold" fontSize={scale(14)} color={foreground}>
          {title}
        </Text>
        {description && (
          <Text iosRenderer="label" fontSize={scale(14)} color={foreground} style={{ opacity: 0.9 }}>
            {description}
          </Text>
        )}
      </Stack>
      {action && (
        <Button
          variant="outline"
          size="sm"
          onPress={() => {
            dismiss();
            action.onPress();
          }}
        >
          {action.label}
        </Button>
      )}
      <Button variant="ghost" size="icon" accessibilityLabel="Dismiss notification" onPress={dismiss}>
        <Icon icon="xmark" size={16} color={foreground} />
      </Button>
    </Row>
  );
}

function show(queue: typeof nativeToast, props: ToastProps, theme?: ReturnType<typeof useResolvedTheme>) {
  // Flyck's presenter announces title/description and manages timers, swipe, keyboard and safe areas.
  const options = {
    title: props.title,
    description: props.description,
    duration: props.duration,
    position: "bottom",
    width: "fill",
    maxWidth: 420,
    offset: 16,
    swipeToDismiss: true,
  } as const;
  return queue.custom(
    ({ dismiss }) => (
      <ThemeProvider {...theme}>
        <Toast {...props} dismiss={dismiss} />
      </ThemeProvider>
    ),
    options,
  );
}

export const toast = Object.assign((props: ToastProps) => show(nativeToast, props), {
  dismiss: (id: string) => nativeToast.dismiss(id),
});

// Capture this route's palette and window before crossing into the native overlay's separate root.
export function useToast() {
  const queue = useNativeToast();
  const theme = useResolvedTheme();
  return { toast: (props: ToastProps) => show(queue, props, theme), dismiss: (id: string) => queue.dismiss(id) };
}
