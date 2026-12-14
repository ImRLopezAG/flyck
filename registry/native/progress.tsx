import { ProgressView } from "@flyck/ui";
import { Label } from "./label";
import { Stack } from "./layout";
import { useColors } from "./theme";

export interface ProgressProps {
  label: string;
  value: number;
  max?: number;
}
export function Progress({ label, value, max = 100 }: ProgressProps) {
  const colors = useColors();
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0)
    throw new RangeError("Expected finite progress and a positive maximum");
  const fraction = Math.max(0, Math.min(1, value / max));
  const percent = Math.floor(fraction * 20) * 5;
  return (
    <Stack>
      <Label>{label + " · " + percent + "%"}</Label>
      <ProgressView
        value={fraction}
        color={colors.primary}
        ios={{ variant: "linear" }}
        android={{ variant: "linear" }}
        layout={{ height: 8 }}
      />
    </Stack>
  );
}
