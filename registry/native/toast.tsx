import { Icon, toast as nativeToast, type ToastAction } from "@flyck/ui";
import { useScaledFontSize, useToast as useNativeToast } from "flyck/kit";
import { Text } from "nitro-ui-renderer";
import { Button } from "./button";
import { Row, Stack } from "./layout";
import { useColors } from "./theme";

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
  palette,
}: ToastProps & {
  dismiss: () => void;
  palette?: ReturnType<typeof useColors>;
}) {
  const defaults = useColors();
  const colors = palette ?? defaults;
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
        <Text fontWeight="semibold" fontSize={scale(14)} color={foreground}>
          {title}
        </Text>
        {description && (
          <Text fontSize={scale(14)} color={foreground} style={{ opacity: 0.9 }}>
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

function show(queue: typeof nativeToast, props: ToastProps, palette?: ReturnType<typeof useColors>) {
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
  return queue.custom(({ dismiss }) => <Toast {...props} dismiss={dismiss} palette={palette} />, options);
}

export const toast = Object.assign((props: ToastProps) => show(nativeToast, props), {
  dismiss: (id: string) => nativeToast.dismiss(id),
});

// Capture this route's palette and window before crossing into the native overlay's separate root.
export function useToast() {
  const queue = useNativeToast();
  const palette = useColors();
  return { toast: (props: ToastProps) => show(queue, props, palette), dismiss: (id: string) => queue.dismiss(id) };
}
