import "@flyck/style/register";
import { describe, expect, it, render } from "nitro-ui-harness";
import { View } from "nitro-ui-renderer";

const host = "http://127.0.0.1:9878";

describe("native style and layout", () => {
  it("paints nested flex columns", async () => {
    // Ordinary unfiltered harness runs have no screenshot host. The visual runner
    // separately requires a verified capture even if this test exits early.
    try {
      if ((await (await fetch(host + "/ready")).text()) !== "visual") return;
    } catch {
      return;
    }
    await render(
      <View className="flex-1 flex-row">
        <View className="flex-1 bg-[#ff0000]" />
        <View layout={{ flex: 2 }}>
          <View className="flex-1 bg-[#ffffff]" />
          <View className="flex-1 bg-[#000000]" />
        </View>
        <View className="flex-1 bg-[#0000ff]" />
      </View>,
    );
    await new Promise<void>((resolve) => setTimeout(resolve, 1200));
    expect((await fetch(host + "/shot")).ok).toBe(true);
  });
});
