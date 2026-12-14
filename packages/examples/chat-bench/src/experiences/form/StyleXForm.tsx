import { stylex } from "@flyck/style";
import { View } from "nitro-ui-renderer";
import { ContactForm, type FrameProps } from "./ContactForm";

const styles = stylex.create({
  summary: {
    padding: 20,
    gap: 8,
    borderRadius: 20,
    backgroundColor: { default: "#ccfbf1", "@media (prefers-color-scheme: dark)": "#134e4a" },
  },
  actions: { gap: 12, paddingLeft: 4, paddingRight: 4 },
});

function StyleXFrame({ children, actions }: FrameProps) {
  if (actions) return <View {...stylex.props(styles.actions)}>{children}</View>;
  return <View {...stylex.props(styles.summary)}>{children}</View>;
}

export function StyleXForm() {
  return <ContactForm Frame={StyleXFrame} />;
}
