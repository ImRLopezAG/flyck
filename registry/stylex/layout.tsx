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
  return <View {...stylex.props(styles.row)} {...props} />;
}

export function Stack(props: ViewProps) {
  return <View {...stylex.props(styles.stack)} {...props} />;
}

export function ButtonFace(props: ViewProps) {
  return <View {...stylex.props(styles.button)} {...props} />;
}

export function InputFrame(props: ViewProps) {
  return <View {...stylex.props(styles.input)} {...props} />;
}

export function CardFrame(props: ViewProps) {
  return <View {...stylex.props(styles.card)} {...props} />;
}

export function CardInset(props: ViewProps) {
  return <View {...stylex.props(styles.inset)} {...props} />;
}
