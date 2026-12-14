import { useState } from "react";
import { Copy } from "./ai-common";
import { Button } from "./button";
import { Input } from "./input";
import { Stack } from "./layout";
import { Sheet, SheetHeader, SheetContent, SheetTitle, SheetTrigger } from "./sheet";

export interface ModelOption {
  id: string;
  name: string;
  provider: string;
  disabled?: boolean;
}

export function ModelSelector({
  models,
  value,
  onValueChange,
}: {
  models: readonly ModelOption[];
  value?: string;
  onValueChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = models.find((model) => model.id === value);
  const groups = new Map<string, ModelOption[]>();
  const filter = query.trim().toLowerCase();
  for (const model of models) {
    if (!`${model.provider} ${model.name}`.toLowerCase().includes(filter)) continue;
    const options = groups.get(model.provider) ?? [];
    options.push(model);
    groups.set(model.provider, options);
  }
  function change(next: boolean) {
    setOpen(next);
    if (!next) setQuery("");
  }
  return (
    <Sheet open={open} onOpenChange={change}>
      <SheetTrigger variant="outline">
        {selected ? `${selected.provider} · ${selected.name}` : "Choose model"}
      </SheetTrigger>
      <SheetContent side="bottom">
        <SheetHeader>
          <SheetTitle>Choose model</SheetTitle>
          <Input
            value={query}
            onChangeText={setQuery}
            placeholder="Search models"
            accessibilityLabel="Search models by provider or name"
          />
        </SheetHeader>
        {!groups.size && <Copy muted>No matching models</Copy>}
        {Array.from(groups, ([provider, options]) => (
          <Stack key={provider} layout={{ paddingHorizontal: 16 }}>
            <Copy muted>{provider}</Copy>
            {options.map((model) => (
              <Button
                key={model.id}
                variant={model.id === value ? "secondary" : "ghost"}
                selected={model.id === value}
                disabled={model.disabled}
                accessibilityLabel={`${provider}, ${model.name}`}
                onPress={() => {
                  change(false);
                  if (model.id !== value) onValueChange(model.id);
                }}
              >
                {model.name}
              </Button>
            ))}
          </Stack>
        ))}
      </SheetContent>
    </Sheet>
  );
}
