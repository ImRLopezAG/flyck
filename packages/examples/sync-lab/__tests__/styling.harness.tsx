import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { Platform } from "nitro-ui-core";
import { createRootRoute, createRoute } from "nitro-router";
import { connectThemeStyles, createNativeThemeHost, registerTheme, themeVariables } from "nitro-router/internal";
import { renderRouter } from "nitro-router/testing";
import { Button } from "nitro-router/ui";
import theme from "../src/theme";

// Theme colours as style variables against the real platform, and nitro-router/ui defaults under
// className. Colours on screen are checked on the simulator and emulator from the style theme lab.

const platform = Platform.OS as "ios" | "android";
type LooseProps = Record<string, unknown>;
const LooseButton = Button as unknown as (props: LooseProps) => React.ReactNode;

describe("styling", () => {
  it("the theme's system primary reaches the styles as the platform's own colour, per scheme", () => {
    registerTheme(theme, platform, createNativeThemeHost());
    const stop = connectThemeStyles();
    const variables = themeVariables()!;
    if (platform === "ios") {
      expect(variables.light["--color-theme-primary"]).toBe("#0088ffff");
      expect(variables.dark["--color-theme-primary"]).toBe("#0091ffff");
    } else {
      // The lab's Android primary is a literal colour, the same in both schemes.
      expect(variables.light["--color-theme-primary"]).toBe("#2E7D32");
      expect(variables.dark["--color-theme-primary"]).toBe("#2E7D32");
    }
    expect(variables.light["--color-theme-background"]).not.toBe(variables.dark["--color-theme-background"]);
    stop();
  });

  it("a Button with a small className keeps its 44-point default tap target", async () => {
    const ref = { current: null as { getFrame(): { width: number; height: number } } | null };
    const root = createRootRoute();
    const home = createRoute({
      getParentRoute: () => root,
      path: "/",
      component: () => <LooseButton ref={ref} title="Hi" size="small" className="mt-2" />,
    });
    const rendered = await renderRouter({ routeTree: root.addChildren([home]), initialUrl: "/" });
    await waitFor(() => expect(ref.current!.getFrame().height).toBeGreaterThanOrEqual(44), { timeout: 5000 });
    rendered.expectInSync();
  });
});
