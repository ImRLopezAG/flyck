import { createFileRoute, useRouter } from "flyck";
import { ScrollView, ScrollViewContent, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { Button } from "../generated/registry-lab/button";
import { Copy } from "../generated/registry-lab/ai-common";
import { samples, scenes } from "../generated/registry-lab/lab";
import { useColors } from "../generated/registry-lab/theme";

export const Route = createFileRoute("/gallery")({ screen: { title: "Components" }, component: Gallery });

function Gallery() {
  const router = useRouter();
  const safe = useSafeAreaInsets();
  return (
    <ScrollView layout={{ flex: 1 }} style={{ background: useColors().background }}>
      <ScrollViewContent layout={{ padding: 16, paddingBottom: safe.bottom + 20, gap: 10 }}>
        {[scenes, samples].map((group, index) => (
          <View key={index} layout={{ gap: 8 }}>
            <Copy muted>{index ? "AI elements" : "Interface"}</Copy>
            {group.map((name) => (
              <Button
                key={name}
                variant="outline"
                onPress={() => void router.navigate({ to: "/scene/$name", params: { name } })}
              >
                {name[0]!.toUpperCase() + name.slice(1).replace("-", " ")}
              </Button>
            ))}
          </View>
        ))}
      </ScrollViewContent>
    </ScrollView>
  );
}
