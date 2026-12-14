import { ScrollView } from "@flyck/ui";
import { ScrollViewContent } from "nitro-ui-renderer";
import { Button } from "./button";

type Actions = { onSelect: (prompt: string) => void; disabled?: boolean };

export function Suggestion({ prompt, onSelect, disabled }: Actions & { prompt: string }) {
  if (typeof prompt !== "string" || !prompt.trim()) return null;
  return (
    <Button
      variant="outline"
      size="sm"
      style={{ cornerRadius: 18 }}
      layout={{ maxWidth: 280 }}
      accessibilityLabel={`Use suggestion, ${prompt}`}
      disabled={disabled}
      onPress={() => onSelect(prompt)}
    >
      {prompt}
    </Button>
  );
}

export function Suggestions({ prompts, ...actions }: Actions & { prompts: readonly string[] }) {
  return (
    <ScrollView
      layout={{ maxHeight: 112, flexShrink: 1 }}
      contentInsetAdjustmentBehavior="never"
      isNestedScrollingEnabled
    >
      <ScrollViewContent layout={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {Array.from(new Set(prompts)).map((prompt) => (
          <Suggestion key={prompt} prompt={prompt} {...actions} />
        ))}
      </ScrollViewContent>
    </ScrollView>
  );
}
