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
import { useState } from "react";
import { View } from "nitro-ui-renderer";
import { Copy } from "./ai-common";
import { Fixture, scenes } from "./fixture";

export { Fixture, scenes };
const steps = [{ id: "scan", summary: "Read the palette", status: "completed" as const, durationMs: 84 }];
export const samples = [
  "Planning",
  "Review",
  "Activity",
  "Workspace",
  "Output",
  "Quality",
  "Sources",
  "Feedback",
] as const;

export function Sample({ name }: { name: (typeof samples)[number] }) {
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
          <Avatar size="sm" accessibilityLabel="Local assistant">
            <AvatarFallback>AI</AvatarFallback>
          </Avatar>
          <Badge variant="secondary">Local demo</Badge>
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
