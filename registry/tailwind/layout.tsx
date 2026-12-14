import { View, type ViewProps } from "nitro-ui-renderer";
import type {} from "@flyck/style";

export function Row(props: ViewProps) {
  return <Frame className="flex-row items-center gap-2" overrides={props} />;
}

export function Stack(props: ViewProps) {
  return <Frame className="flex-col gap-2" overrides={props} />;
}

export function ButtonFace(props: ViewProps) {
  return <Frame className="flex-row items-center justify-center gap-2 rounded-[8px]" overrides={props} />;
}

export function InputFrame(props: ViewProps) {
  return <Frame className="flex-row items-center border rounded-[8px]" overrides={props} />;
}

export function CardFrame(props: ViewProps) {
  return <Frame className="flex-col gap-6 py-6 border rounded-[14px]" overrides={props} />;
}

export function CardInset(props: ViewProps) {
  return <Frame className="flex-col px-6" overrides={props} />;
}

// Preserve compiled spacing and radii when the caller overrides individual native properties.
function Frame({ overrides, ...base }: ViewProps & { overrides: ViewProps }) {
  return (
    <View
      {...base}
      {...overrides}
      layout={{ ...base.layout, ...overrides.layout }}
      style={{ ...base.style, ...overrides.style }}
    />
  );
}
