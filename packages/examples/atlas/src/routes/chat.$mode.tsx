import { View, useSafeAreaInsets } from "nitro-ui-renderer";
import { useState } from "react";
import { createFileRoute } from "flyck";
import { Markdown } from "@flyck/markdown";
import { Chat } from "../generated/registry-lab/ai-chat";
import { Copy } from "../generated/registry-lab/ai-common";
import { local, offline } from "../provider";

export const Route = createFileRoute("/chat/$mode")({
  screen: ({ params }) => ({ title: params.mode === "local" ? "Qwen · Local" : "Atlas · Offline" }),
  component: Conversation,
});

function Conversation() {
  const live = Route.useParams().mode === "local";
  const [attached, setAttached] = useState(false);
  return (
    <View layout={{ flex: 1, paddingTop: useSafeAreaInsets().top }}>
      <Chat
        provider={live ? local : offline}
        markdown={Markdown}
        actions={
          live
            ? (message) =>
                message.status === "failed" ? (
                  <Copy muted>Check Ollama on port 11439 and the Qwen model, then retry.</Copy>
                ) : null
            : undefined
        }
        initialMessages={
          live
            ? []
            : [
                {
                  id: "intro",
                  role: "assistant",
                  parts: [
                    { type: "text", text: "**Welcome to Atlas.** Try a sample prompt or attach the example palette." },
                  ],
                },
              ]
        }
        suggestions={live ? ["Write a short haiku", "Explain gravity"] : ["Plan a weekend", "Show code"]}
        attachments={
          live
            ? undefined
            : {
                files: attached
                  ? [{ id: "palette", name: "palette.json", status: "ready", mediaType: "application/json" }]
                  : [],
                pick: () => setAttached(true),
                remove: () => setAttached(false),
                sent: () => setAttached(false),
              }
        }
      />
    </View>
  );
}
