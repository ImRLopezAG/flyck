import { createContext, useContext, type RefObject } from "react";
import { ListItem, type TextFieldHandle } from "@flyck/ui";
import { useScaledFontSize, useAccessibility } from "flyck/kit";
import { Text } from "nitro-ui-renderer";
import { useColors } from "./theme";

export const FieldContext = createContext<{
  input: RefObject<TextFieldHandle | null>;
  label?: string;
  description?: string;
  error?: string;
  disabled?: boolean;
  invalid?: boolean;
} | null>(null);

export function Label({ children, onPress }: { children: string; onPress?: () => void }) {
  const field = useContext(FieldContext);
  const scaled = useScaledFontSize();
  const { reduceMotion } = useAccessibility();
  const label = (
    <Text
      iosRenderer="label"
      color={useColors().foreground}
      fontSize={scaled(14)}
      lineHeight={scaled(14)}
      fontWeight="medium"
      style={{ opacity: field?.disabled ? 0.5 : 1 }}
    >
      {children}
    </Text>
  );
  if (field?.disabled || (!field && !onPress)) return label;
  return (
    <ListItem
      title=""
      field={label}
      pressedStyle={{ opacity: 0.75, duration: reduceMotion ? 0 : 0.09 }}
      accessibilityLabel={children}
      onPress={onPress ?? (() => field?.input.current?.focus())}
      layout={{ minHeight: 0, paddingHorizontal: 0, paddingVertical: 0 }}
    />
  );
}
