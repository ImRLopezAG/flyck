import { useRef, useState } from "react";
import { createFileRoute, setColorScheme, useRouter } from "flyck";
import { useScaledFontSize } from "flyck/kit";
import { ScrollView, ScrollViewContent, Text, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { Lottie, type LottieRef } from "@flyck/lottie";
import pulse from "@flyck/lottie/pulse.json";
import { Button } from "../generated/registry-lab/button";
import { Copy } from "../generated/registry-lab/ai-common";
import { useColors, useResolvedTheme } from "../generated/registry-lab/theme";
import { engine } from "../generated/registry-lab/engine";

export const Route = createFileRoute("/")({ screen: { headerShown: false, title: "Atlas" }, component: Home });

function Home() {
  const router = useRouter();
  const safe = useSafeAreaInsets();
  const colors = useColors();
  const scale = useScaledFontSize();
  const { mode } = useResolvedTheme();
  const player = useRef<LottieRef>(null);
  const [paused, setPaused] = useState(false);
  const [error, setError] = useState(false);
  return (
    <ScrollView contentInsetAdjustmentBehavior="never" layout={{ flex: 1 }} style={{ background: colors.background }}>
      <ScrollViewContent
        layout={{ paddingHorizontal: 24, paddingTop: safe.top + 16, paddingBottom: safe.bottom + 24, gap: 24 }}
      >
        <View layout={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text iosRenderer="label" color={colors.foreground} fontSize={scale(21)} fontWeight="bold">
            Atlas
          </Text>
          <Button variant="outline" size="sm" onPress={() => setColorScheme(mode === "dark" ? "light" : "dark")}>
            {mode === "dark" ? "Light mode" : "Dark mode"}
          </Button>
        </View>
        <View layout={{ padding: 20, gap: 14 }} style={{ background: colors.secondary, cornerRadius: 24 }}>
          <View layout={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Lottie
              ref={player}
              source={pulse}
              autoplay
              loop
              layout={{ width: 70, height: 70 }}
              onError={() => setError(true)}
            />
            {error ? (
              <Copy muted>Animation unavailable</Copy>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                onPress={() => {
                  if (paused) player.current?.play();
                  else player.current?.pause();
                  setPaused(!paused);
                }}
              >
                {paused ? "Play animation" : "Pause animation"}
              </Button>
            )}
          </View>
          <Text iosRenderer="label" fontWeight="bold" color={colors.foreground} fontSize={scale(32)}>
            Start a conversation
          </Text>
          <Copy muted>Try a scripted reply on this device or talk to Qwen on your development machine.</Copy>
          <Button onPress={() => void router.navigate({ to: "/chat/$mode", params: { mode: "offline" } })}>
            Try offline chat
          </Button>
          <Button
            variant="outline"
            onPress={() => void router.navigate({ to: "/chat/$mode", params: { mode: "local" } })}
          >
            Chat with Qwen
          </Button>
        </View>
        <View layout={{ gap: 10 }}>
          <Text iosRenderer="label" color={colors.foreground} fontWeight="semibold" fontSize={scale(22)}>
            Component gallery
          </Text>
          <Copy muted>Explore native inputs, menus, charts and AI tools in 24 interactive scenes.</Copy>
          <Button variant="outline" onPress={() => void router.navigate({ to: "/gallery" })}>
            Browse components
          </Button>
          <Copy muted>{engine + " · Zinc"}</Copy>
        </View>
      </ScrollViewContent>
    </ScrollView>
  );
}
