import type { ComponentProps } from "react";
import { useScaledFontSize } from "flyck/kit";
import { Text } from "nitro-ui-renderer";
import { useColors } from "./theme";

const typeScale = {
  h1: [36, 40, "bold"],
  h2: [30, 36, "semibold"],
  h3: [24, 32, "semibold"],
  h4: [20, 28, "semibold"],
  p: [16, 28, "regular"],
  lead: [20, 28, "regular"],
  large: [18, 28, "semibold"],
  small: [14, 20, "medium"],
  muted: [14, 20, "regular"],
  code: [14, 20, "semibold"],
} as const;

export type TypographyProps = ComponentProps<typeof Text> & { variant?: keyof typeof typeScale };

export function Typography({ variant = "p", ...props }: TypographyProps) {
  const scaled = useScaledFontSize();
  const c = useColors();
  const [size, height, weight] = typeScale[variant];
  return (
    <Text
      iosRenderer="label"
      color={variant === "muted" || variant === "lead" ? c.mutedForeground : c.foreground}
      fontSize={scaled(size)}
      lineHeight={scaled(height)}
      fontWeight={weight}
      {...props}
    />
  );
}
