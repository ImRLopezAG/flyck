// The chat drawn with StyleX. Each `stylex.props()` spread compiles to native layout and style
// props; per-scheme values follow the system appearance.

import { stylex } from "@flyck/style";
import { Text, View } from "nitro-ui-renderer";
import { ChatView, type ChatProps, type ChatSkin } from "./chat-view";

const DARK = "@media (prefers-color-scheme: dark)";

const s = stylex.create({
  screen: { flex: 1, backgroundColor: { default: "#fafafa", [DARK]: "#000000" } },
  empty: { alignItems: "center", gap: 8 },
  emptyTitle: { fontSize: 20, fontWeight: 600, textAlign: "center", color: { default: "#18181b", [DARK]: "#fafafa" } },
  emptyBody: { fontSize: 16, textAlign: "center", color: { default: "#52525b", [DARK]: "#a1a1aa" } },
  bubble: { maxWidth: "82%", paddingLeft: 14, paddingRight: 14, borderRadius: 20 },
  user: {
    gap: 8,
    paddingTop: 10,
    paddingBottom: 10,
    backgroundColor: { default: "#0f766e", [DARK]: "#115e59" },
  },
  assistant: {
    gap: 10,
    paddingTop: 12,
    paddingBottom: 12,
    borderWidth: 1,
    backgroundColor: { default: "#ffffff", [DARK]: "#18181b" },
    borderColor: { default: "#e4e4e7", [DARK]: "#27272a" },
  },
  status: { fontSize: 12, paddingLeft: 4, paddingRight: 4, color: { default: "#71717a", [DARK]: "#a1a1aa" } },
  error: { fontWeight: 500, color: { default: "#b91c1c", [DARK]: "#fca5a5" } },
  code: {
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: 1,
    backgroundColor: { default: "#f4f4f5", [DARK]: "#09090b" },
    borderColor: { default: "#e4e4e7", [DARK]: "#27272a" },
  },
  codeHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingLeft: 12,
  },
  codeLanguage: { fontSize: 12, fontWeight: 500, color: { default: "#52525b", [DARK]: "#a1a1aa" } },
  quote: { paddingLeft: 12, borderRadius: 6, backgroundColor: { default: "#f0fdfa", [DARK]: "#042f2e" } },
  rule: { height: 1, marginTop: 4, marginBottom: 4, backgroundColor: { default: "#e4e4e7", [DARK]: "#27272a" } },
  thumb: {
    width: 64,
    height: 64,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: { default: "#e4e4e7", [DARK]: "#27272a" },
  },
  composer: {
    paddingLeft: 8,
    paddingRight: 8,
    paddingTop: 8,
    backgroundColor: { default: "#fffffff2", [DARK]: "#09090bf2" },
  },
  field: {
    flex: 1,
    minHeight: 44,
    justifyContent: "center",
    paddingLeft: 12,
    paddingRight: 12,
    borderRadius: 22,
    borderWidth: 1,
    backgroundColor: { default: "#f4f4f5", [DARK]: "#18181b" },
    borderColor: { default: "#e4e4e7", [DARK]: "#3f3f46" },
  },
});

const skin: ChatSkin = {
  Screen: ({ children }) => <View {...stylex.props(s.screen)}>{children}</View>,
  Empty: ({ title, body }) => (
    <View {...stylex.props(s.empty)}>
      <Text {...stylex.props(s.emptyTitle)}>{title}</Text>
      <Text {...stylex.props(s.emptyBody)}>{body}</Text>
    </View>
  ),
  Bubble: ({ role, children }) => (
    <View {...stylex.props(s.bubble, role === "user" ? s.user : s.assistant)}>{children}</View>
  ),
  Status: ({ tone, children }) => <Text {...stylex.props(s.status, tone === "error" && s.error)}>{children}</Text>,
  CodeFrame: ({ language, children, actions }) => (
    <View {...stylex.props(s.code)}>
      <View {...stylex.props(s.codeHeader)}>
        <Text {...stylex.props(s.codeLanguage)}>{language}</Text>
        {actions}
      </View>
      {children}
    </View>
  ),
  Quote: ({ children }) => <View {...stylex.props(s.quote)}>{children}</View>,
  Rule: () => <View {...stylex.props(s.rule)} />,
  Thumb: ({ children }) => <View {...stylex.props(s.thumb)}>{children}</View>,
  Composer: ({ children }) => <View {...stylex.props(s.composer)}>{children}</View>,
  Field: ({ children }) => <View {...stylex.props(s.field)}>{children}</View>,
};

/** The chat screen styled with StyleX. Every prop is optional; see `ChatProps`. */
export function StyleXChat(props: ChatProps) {
  return <ChatView skin={skin} {...props} />;
}
