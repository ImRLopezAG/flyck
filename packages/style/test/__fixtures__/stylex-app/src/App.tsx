import { View } from "nitro-ui-renderer";
import { stylex } from "nitro-router/style";
import { colors, red } from "./tokens.stylex";

const s = stylex.create({
  card: {
    padding: 16,
    borderRadius: 14,
    backgroundColor: { default: "#fafafa", "@media (prefers-color-scheme: dark)": "#18181b" },
    transform: { default: null, ":active": "scale(0.95)" },
    transitionProperty: "transform",
    transitionDuration: "150ms",
    "::before": { content: '""' },
  },
  plain: { padding: 20, borderRadius: 14 },
  token: { backgroundColor: colors.accent },
  wide: { padding: { default: 4, "@media (min-width: 768px)": 8 } },
  hover: { opacity: { default: 1, ":hover": 0.5 } },
  sized: (width: number) => ({ width }),
});

export const Card = () => <View {...stylex.props(s.card)} />;
export const Plain = () => <View {...stylex.props(s.plain)} />;
export const Token = () => <View {...stylex.props(s.token)} />;
export const Themed = () => (
  <View {...stylex.props(red)}>
    <View {...stylex.props(s.token)} />
  </View>
);
export const Wide = () => <View {...stylex.props(s.wide)} />;
export const Hover = () => <View {...stylex.props(s.hover)} />;
export const Sized = ({ width }: { width: number }) => <View {...stylex.props(s.sized(width))} />;
