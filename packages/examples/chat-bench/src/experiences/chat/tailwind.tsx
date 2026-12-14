// The chat drawn with static Tailwind classes. Every class list is a literal, so the build turns
// it into native layout and style props; `dark:` follows the system appearance.

import { Text, View } from "nitro-ui-renderer";
import { ChatView, type ChatProps, type ChatSkin } from "./chat-view";

const skin: ChatSkin = {
  Screen: ({ children }) => <View className="flex-1 bg-zinc-50 dark:bg-black">{children}</View>,
  Empty: ({ title, body }) => (
    <View className="items-center gap-2">
      <Text className="text-xl font-semibold text-zinc-900 dark:text-zinc-50 text-center">{title}</Text>
      <Text className="text-base text-zinc-600 dark:text-zinc-400 text-center">{body}</Text>
    </View>
  ),
  Bubble: ({ role, children }) => (
    <View
      className={
        role === "user"
          ? "max-w-[82%] gap-2 px-3.5 py-2.5 rounded-[20px] bg-teal-700 dark:bg-teal-800"
          : "max-w-[82%] gap-2.5 px-3.5 py-3 rounded-[20px] bg-white border border-zinc-200 dark:bg-zinc-900 dark:border-zinc-800"
      }
    >
      {children}
    </View>
  ),
  Status: ({ tone, children }) => (
    <Text
      className={
        tone === "error"
          ? "text-xs font-medium text-red-700 dark:text-red-300 px-1"
          : "text-xs text-zinc-500 dark:text-zinc-400 px-1"
      }
    >
      {children}
    </Text>
  ),
  CodeFrame: ({ language, children, actions }) => (
    <View className="rounded-xl overflow-hidden border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950">
      <View className="flex-row items-center justify-between pl-3">
        <Text className="text-xs font-medium text-zinc-600 dark:text-zinc-400">{language}</Text>
        {actions}
      </View>
      {children}
    </View>
  ),
  Quote: ({ children }) => <View className="pl-3 rounded-md bg-teal-50 dark:bg-teal-950">{children}</View>,
  Rule: () => <View className="h-px bg-zinc-200 dark:bg-zinc-800 my-1" />,
  Thumb: ({ children }) => (
    <View className="w-16 h-16 rounded-xl overflow-hidden bg-zinc-200 dark:bg-zinc-800">{children}</View>
  ),
  Composer: ({ children }) => <View className="px-2 pt-2 bg-white/95 dark:bg-zinc-950/95">{children}</View>,
  Field: ({ children }) => (
    <View className="flex-1 min-h-11 justify-center px-3 rounded-[22px] bg-zinc-100 border border-zinc-200 dark:bg-zinc-900 dark:border-zinc-700">
      {children}
    </View>
  ),
};

/** The chat screen styled with Tailwind. Every prop is optional; see `ChatProps`. */
export function TailwindChat(props: ChatProps) {
  return <ChatView skin={skin} {...props} />;
}
