import type { ViewProps } from "nitro-ui-renderer";
import { Stack } from "./layout";

export function AspectRatio({ ratio = 1, layout, ...props }: ViewProps & { ratio?: number }) {
  if (!Number.isFinite(ratio) || ratio <= 0) throw new RangeError("AspectRatio requires a finite, positive ratio");
  return <Stack {...props} layout={{ width: "100%", overflow: "hidden", gap: 0, ...layout, aspectRatio: ratio }} />;
}
