import { View, type ViewProps } from "nitro-ui-renderer";
import { stylex } from "@flyck/style";

const styles = stylex.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  stack: { flexDirection: "column", gap: 8 },
  button: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 8 },
  input: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 8 },
  card: { flexDirection: "column", gap: 24, paddingBlock: 24, borderWidth: 1, borderRadius: 14 },
  inset: { flexDirection: "column", paddingInline: 24 },
});

export function Row(props: ViewProps) {
  return <Frame {...stylex.props(styles.row)} overrides={props} />;
}

export function Stack(props: ViewProps) {
  return <Frame {...stylex.props(styles.stack)} overrides={props} />;
}

export function ButtonFace(props: ViewProps) {
  return <Frame {...stylex.props(styles.button)} overrides={props} />;
}

export function InputFrame(props: ViewProps) {
  return <Frame {...stylex.props(styles.input)} overrides={props} />;
}

export function CardFrame(props: ViewProps) {
  return <Frame {...stylex.props(styles.card)} overrides={props} />;
}

export function CardInset(props: ViewProps) {
  return <Frame {...stylex.props(styles.inset)} overrides={props} />;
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
