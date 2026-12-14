import { useState } from "react";
import { createFileRoute, useRouter } from "flyck";
import { ScrollView, ScrollViewContent, View, useSafeAreaInsets, useKeyboardInset } from "nitro-ui-renderer";
import { Button } from "../generated/registry-lab/button";
import { Input } from "../generated/registry-lab/input";
import { Copy } from "../generated/registry-lab/ai-common";
import { samples, scenes } from "../generated/registry-lab/lab";
import { useColors } from "../generated/registry-lab/theme";
import catalog from "../catalog.json";

export const Route = createFileRoute("/gallery")({ screen: { title: "Components" }, component: Gallery });

const destinations = [...scenes, ...samples, "chat"] as const;
const normalize = (text: string) => text.toLowerCase().replace(/[-_ ]/g, "");
const count = Object.values(catalog).flat().length;

function Gallery() {
  const router = useRouter();
  const safe = useSafeAreaInsets();
  const keyboard = useKeyboardInset();
  const [query, setQuery] = useState("");
  const term = normalize(query);
  const results = destinations.filter(
    (name) => normalize(name).includes(term) || catalog[name].some((id) => normalize(id).includes(term)),
  );
  return (
    <View
      layout={{ flex: 1, paddingTop: safe.top, paddingBottom: keyboard + safe.bottom }}
      style={{ background: useColors().background }}
    >
      <View layout={{ padding: 16 }}>
        <Input
          accessibilityLabel="Find a component"
          placeholder={`Search ${count} components`}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
        />
      </View>
      <ScrollView layout={{ flex: 1 }} contentInsetAdjustmentBehavior="never">
        <ScrollViewContent layout={{ paddingHorizontal: 16, paddingBottom: 20, gap: 16 }}>
          {results.length === 0 && <Copy muted>No matches. Try “calendar” or “code block”.</Copy>}
          {results.map((name) => (
            <View key={name} layout={{ gap: 6 }}>
              <Button
                variant="outline"
                onPress={() => {
                  if (name === "chat") void router.navigate({ to: "/chat/$mode", params: { mode: "offline" } });
                  else void router.navigate({ to: "/scene/$name", params: { name } });
                }}
              >
                {name === "chat" ? "Offline chat" : name[0]!.toUpperCase() + name.slice(1).replace("-", " ")}
              </Button>
              <Copy muted>{catalog[name].join(" · ")}</Copy>
            </View>
          ))}
        </ScrollViewContent>
      </ScrollView>
    </View>
  );
}
