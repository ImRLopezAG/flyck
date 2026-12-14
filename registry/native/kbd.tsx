import { AccessibleView, useScaledFontSize } from "flyck/kit";
import type { ViewProps } from "nitro-ui-renderer";
import { Row } from "./layout";
import { Typography } from "./typography";
import { useColors } from "./theme";

export function Kbd({ children, accessibilityLabel }: { children: string; accessibilityLabel?: string }) {
  const c = useColors();
  const scaled = useScaledFontSize();
  return (
    <AccessibleView
      accessibilityLabel={accessibilityLabel ?? children}
      layout={{ minWidth: 20, minHeight: 20, paddingHorizontal: 5, alignSelf: "center", justifyContent: "center" }}
      style={{ background: c.muted, cornerRadius: 4 }}
    >
      <Typography
        variant="small"
        color={c.mutedForeground}
        textAlign="center"
        fontSize={scaled(12)}
        lineHeight={scaled(16)}
      >
        {children}
      </Typography>
    </AccessibleView>
  );
}

export function KbdGroup({ layout, ...props }: ViewProps) {
  return <Row {...props} layout={{ gap: 4, ...layout }} />;
}
