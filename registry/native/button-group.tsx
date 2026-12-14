import { Fragment } from "react";
import { View, type ViewProps } from "nitro-ui-renderer";
import { Button, type ButtonProps } from "./button";
import { Row } from "./layout";
import { useColors } from "./theme";

export function ButtonGroup({
  items,
  orientation = "horizontal",
  style,
  layout,
  ...props
}: Omit<ViewProps, "children"> & {
  items: readonly (ButtonProps & { id: string })[];
  orientation?: "horizontal" | "vertical";
}) {
  const c = useColors();
  const vertical = orientation === "vertical";
  return (
    <Row
      {...props}
      layout={{
        alignSelf: "flex-start",
        alignItems: "stretch",
        borderWidth: 1,
        overflow: "hidden",
        gap: 0,
        flexDirection: vertical ? "column" : "row",
        ...layout,
      }}
      style={{ borderColor: c.border, cornerRadius: 8, ...style }}
    >
      {items.map(({ id, layout, style, ...button }, index) => (
        <Fragment key={id}>
          {index > 0 && <View layout={vertical ? { height: 1 } : { width: 1 }} style={{ background: c.border }} />}
          <Button
            variant="ghost"
            {...button}
            layout={{ alignSelf: "stretch", minHeight: 44, ...layout }}
            style={{ cornerRadius: 0, ...style }}
          />
        </Fragment>
      ))}
    </Row>
  );
}
