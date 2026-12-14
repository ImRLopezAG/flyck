import { useState } from "react";
import { Text } from "nitro-ui-renderer";
import { useScaledFontSize } from "flyck/kit";
import { Button } from "./button";
import { Input } from "./input";
import { Stack } from "./layout";
import { useColors } from "./theme";

export interface CommandItem {
  value: string;
  label: string;
  keywords?: readonly string[];
  group?: string;
  disabled?: boolean;
}
export interface CommandProps {
  items: readonly CommandItem[];
  onSelect: (value: string) => void;
  selected?: string;
  placeholder?: string;
  empty?: string;
  autoFocus?: boolean;
}

export function Command({
  items,
  onSelect,
  selected,
  placeholder = "Search commands",
  empty = "No results",
  autoFocus,
}: CommandProps) {
  const [query, setQuery] = useState("");
  const colors = useColors();
  const scale = useScaledFontSize();
  function matches(text: string) {
    const terms = text.trim().toLowerCase().split(/\s+/);
    return items.filter((item) => {
      const index = [item.label, item.group, ...(item.keywords ?? [])].join(" ").toLowerCase();
      return terms.every((term) => index.includes(term));
    });
  }
  const results = matches(query);
  return (
    <Stack
      layout={{ borderWidth: 1, padding: 4, gap: 2 }}
      style={{ background: colors.popover, borderColor: colors.border, cornerRadius: 8 }}
    >
      <Input
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        autoFocus={autoFocus}
        value={query}
        onChangeText={setQuery}
        returnKeyType="search"
        onSubmit={(text) => {
          const first = matches(text).find((item) => !item.disabled);
          if (first) onSelect(first.value);
        }}
      />
      {!results.length && (
        <Text iosRenderer="label" layout={{ padding: 16 }} color={colors.mutedForeground} fontSize={scale(14)}>
          {empty}
        </Text>
      )}
      {results.map((item, i) => (
        <Stack key={item.value} layout={{ gap: 0 }}>
          {item.group && item.group !== results[i - 1]?.group && (
            <Text
              iosRenderer="label"
              layout={{ padding: 8 }}
              color={colors.mutedForeground}
              fontSize={scale(12)}
              fontWeight="medium"
            >
              {item.group}
            </Text>
          )}
          <Button
            variant={item.value === selected ? "secondary" : "ghost"}
            size="sm"
            layout={{ width: "100%", justifyContent: "flex-start" }}
            selected={item.value === selected}
            disabled={item.disabled}
            onPress={() => onSelect(item.value)}
          >
            {item.label}
          </Button>
        </Stack>
      ))}
    </Stack>
  );
}
