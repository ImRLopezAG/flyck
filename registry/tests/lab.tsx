import { Questionnaire } from "./ai-questionnaire";
import { InlineCitation } from "./ai-inline-citation";
import { Reasoning } from "./ai-reasoning";
import { ChainOfThought } from "./ai-chain-of-thought";
import { StackTrace } from "./ai-stack-trace";
import { Marker } from "./ai-marker";
import { TestResults } from "./ai-test-results";
import { Terminal } from "./ai-terminal";
import { CodeBlock } from "./ai-code-block";
import { FileTree } from "./ai-file-tree";
import { Trace } from "./ai-trace";
import { Queue } from "./ai-queue";
import { Subagent } from "./ai-subagent";
import { Task } from "./ai-task";
import { Checkpoint } from "./ai-checkpoint";
import { Confirmation } from "./ai-confirmation";
import { Tool } from "./ai-tool";
import { Plan } from "./ai-plan";
import { Context } from "./ai-context";
import { ModelSelector } from "./ai-model-selector";
import { Avatar, AvatarFallback } from "./avatar";
import { Badge } from "./badge";
import { useLayoutEffect, useState } from "react";
import { getColorSchemePreference, setColorScheme } from "flyck";
import { View, useSafeAreaInsets } from "nitro-ui-renderer";
import { Chat, type ChatProvider } from "./ai-chat";
import { Copy } from "./ai-common";
import { Button } from "./button";
import { Fixture, scenes } from "./fixture";
import { ThemeProvider, useColors } from "./theme";

const demo: ChatProvider = async ({ messages, signal, text, part }) => {
  const prompt = messages.at(-1)?.parts.find((p) => p.type === "text")?.text ?? "";
  const reply = prompt.toLowerCase().includes("theme")
    ? "Tap Dark or Light above to change the theme. Your messages and draft stay in place."
    : "Try Gallery to explore the controls. Use Next to cycle through forms, charts, menus and more. Return to Chat when you are ready.";
  for (const word of reply.split(" ")) {
    await new Promise<void>((resolve) => setTimeout(resolve, 95));
    if (signal.aborted) return;
    text(word + " ");
  }
  part({
    type: "sources",
    sources: [{ id: "guide", title: "Component reference", url: "https://ui.shadcn.com/docs/components" }],
  });
  part({ type: "public-summary", summary: "Selected a local example. No data left this device." });
};

export function RegistryLab() {
  const [dark, setDark] = useState(false);
  useLayoutEffect(() => {
    const previous = getColorSchemePreference();
    setColorScheme(dark ? "dark" : "light");
    return () => setColorScheme(previous);
  }, [dark]);
  return (
    <ThemeProvider palette="zinc" mode={dark ? "dark" : "light"}>
      <Lab dark={dark} toggle={() => setDark((value) => !value)} />
    </ThemeProvider>
  );
}

function Lab({ dark, toggle }: { dark: boolean; toggle: () => void }) {
  const [index, setIndex] = useState(-1);
  const [attached, setAttached] = useState(false);
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const scene = scenes[index];
  const sample = samples[index - scenes.length];
  return (
    <View layout={{ flex: 1, paddingTop: insets.top }} style={{ background: colors.background }}>
      <View layout={{ flexDirection: "row", alignItems: "center", padding: 10, gap: 8 }}>
        <Button size="sm" variant="outline" onPress={() => setIndex(index >= 0 ? -1 : 0)}>
          {index >= 0 ? "Chat" : "Gallery"}
        </Button>
        {scene || sample ? (
          <Copy muted>{scene ?? sample ?? ""}</Copy>
        ) : (
          <>
            <Avatar size="sm" accessibilityLabel="Demo assistant">
              <AvatarFallback>AI</AvatarFallback>
            </Avatar>
            <Badge variant="secondary">Local demo</Badge>
          </>
        )}
        <View layout={{ flex: 1 }} />
        {index >= 0 && (
          <Button size="sm" onPress={() => setIndex((index + 1) % (scenes.length + samples.length))}>
            Next
          </Button>
        )}
        <Button size="sm" variant="ghost" onPress={toggle}>
          {dark ? "Light" : "Dark"}
        </Button>
      </View>
      {sample ? (
        <Sample key={sample} name={sample} />
      ) : scene ? (
        <Fixture key={scene} scene={scene} mode={dark ? "dark" : "light"} palette="zinc" />
      ) : (
        <Chat
          provider={demo}
          initialMessages={[
            {
              id: "intro",
              role: "assistant",
              parts: [
                {
                  type: "text",
                  text: "Welcome to Native Studio. Pick a question or attach a sample file to try the composer.",
                },
              ],
            },
          ]}
          suggestions={["Explore controls", "Change theme"]}
          attachments={{
            files: attached
              ? [
                  {
                    id: "demo",
                    name: "palette.json",
                    status: "ready",
                    mediaType: "application/json",
                    sizeBytes: 256,
                  },
                ]
              : [],
            pick: () => setAttached(true),
            remove: () => setAttached(false),
            sent: () => setAttached(false),
          }}
        />
      )}
    </View>
  );
}
const steps = [{ id: "scan", summary: "Read the palette", status: "completed" as const, durationMs: 84 }];
const samples = ["Planning", "Review", "Activity", "Workspace", "Output", "Quality", "Sources", "Feedback"] as const;

function Sample({ name }: { name: (typeof samples)[number] }) {
  const [notice, setNotice] = useState("");
  const [model, setModel] = useState("local");
  const [approved, setApproved] = useState(false);
  const [checked, setChecked] = useState(false);
  return (
    <View layout={{ flex: 1, padding: 16, gap: 12 }}>
      {name === "Planning" && (
        <>
          <ModelSelector
            value={model}
            models={[
              { id: "local", name: "Demo", provider: "Local" },
              { id: "preview", name: "Preview", provider: "Local" },
            ]}
            onValueChange={setModel}
          />
          <Context used={1536} limit={8192} />
          <Plan
            title="Build a palette"
            version="1"
            sections={[{ id: "colors", title: "Contrast", body: "Check foreground colors in both themes." }]}
            approved={approved}
            onApprove={() => setApproved(true)}
          />
        </>
      )}
      {name === "Review" && (
        <>
          <Tool tool={{ name: "Read palette", status: "result", output: "5 colors" }} />
          <Confirmation
            call={{ id: "preview", name: "Preview theme", parameters: "Use Zinc in this demo only" }}
            onDecision={(_, ok) => setNotice(ok ? "Preview approved" : "Preview declined")}
          />
          <Checkpoint id="draft" label="Initial palette" onRestore={() => setNotice("Demo restored")} />
        </>
      )}
      {name === "Activity" && (
        <>
          <Task task={steps[0]!} checked={checked} onCheckedChange={(_, value) => setChecked(value)} />
          <Subagent actors={[{ id: "colors", summary: "Theme audit", status: "completed", events: steps }]} />
          <Queue items={steps} height={120} />
          <Trace events={steps} height={130} />
        </>
      )}
      {name === "Workspace" && (
        <>
          <FileTree
            nodes={[{ id: "src", name: "src", children: [{ id: "theme", name: "theme.ts" }] }]}
            defaultExpanded={["src"]}
            height={160}
          />
          <CodeBlock language="ts" code={'const palette = "zinc";'} />
        </>
      )}
      {name === "Output" && (
        <>
          <Terminal
            lines={[
              { id: "run", text: "$ check theme" },
              { id: "result", text: "Contrast checks passed." },
            ]}
            height={180}
          />
          <TestResults
            results={[{ id: "contrast", suite: "Palette", name: "Foreground contrast", status: "passed" }]}
            height={180}
          />
        </>
      )}
      {name === "Quality" && (
        <>
          <Marker label="Sample diagnostics" />
          <StackTrace frames={[{ id: "demo", line: 14, column: 2 }]} publicLabels={new Map([["demo", "theme.ts"]])} />
          <ChainOfThought publicSteps={steps} publicSummary="Compared the public swatches." />
          <Reasoning publicSummary="Selected Zinc for a neutral background." />
        </>
      )}
      {name === "Sources" && (
        <InlineCitation
          spans={[{ text: "Browse the component reference", sourceIds: ["guide"] }]}
          sources={[{ id: "guide", title: "shadcn/ui", url: "https://ui.shadcn.com/docs/components" }]}
          onOpen={setNotice}
        />
      )}
      {name === "Feedback" && (
        <Questionnaire
          questions={[
            {
              id: "theme",
              label: "Which theme do you prefer?",
              required: true,
              options: [
                { id: "dark", label: "Dark" },
                { id: "light", label: "Light" },
              ],
            },
          ]}
          onSubmit={(answers) => setNotice("Selected " + answers.get("theme")?.choices.join(", "))}
        />
      )}
      {notice ? <Copy>{notice}</Copy> : null}
    </View>
  );
}
