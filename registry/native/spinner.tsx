import { ProgressView } from "@flyck/ui";
import { useAccessibility, useScaledFontSize } from "flyck/kit";
import { Text } from "nitro-ui-renderer";
import { Row } from "./layout";
import { useColors } from "./theme";

export interface SpinnerProps {
  label?: string;
}
export function Spinner({ label = "Loading…" }: SpinnerProps) {
  const colors = useColors();
  const scale = useScaledFontSize();
  const { reduceMotion } = useAccessibility();
  return (
    <Row layout={{ minHeight: 24 }}>
      {!reduceMotion && (
        <ProgressView
          ios={{ variant: "circular" }}
          android={{ variant: "circular" }}
          color={colors.primary}
          layout={{ width: 24, height: 24 }}
        />
      )}
      <Text iosRenderer="label" fontSize={scale(14)} color={colors.mutedForeground} layout={{ flexShrink: 1 }}>
        {label}
      </Text>
    </Row>
  );
}
