import { View, type ViewProps } from "nitro-ui-renderer";
import { useColors } from "./theme";

export function Separator({
  orientation,
  layout,
  style,
}: Pick<ViewProps, "layout" | "style"> & {
  orientation?: "horizontal" | "vertical";
}) {
  return (
    <View
      isUserInteractionEnabled={false}
      layout={{ alignSelf: "stretch", ...(orientation === "vertical" ? { width: 1 } : { height: 1 }), ...layout }}
      style={{ background: useColors().border, ...style }}
    />
  );
}
