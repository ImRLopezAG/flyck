// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import { createRef, Profiler } from "react";
import { describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { createStackNavigator, NavigationContainer } from "nitro-ui-navigation";
import { Appearance, Text, View, type ViewRef } from "nitro-ui-renderer";

// Colour pairs from `dark:` classes resolve natively: a scheme switch costs no React render, and it
// reaches a screen back in the stack. Run it on the simulator and the emulator.

type Navigation = {
  dispatch(action: object): void;
  isReady(): boolean;
};

const Stack = createStackNavigator();
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const LIGHT = 0xff0000ff;
const DARK = 0x0000ffff;
const commits: Record<string, number> = { Home: 0, Detail: 0 };
const views: Record<string, { current: ViewRef | null }> = { Home: createRef(), Detail: createRef() };

function Screen({ name }: { name: "Home" | "Detail" }) {
  return (
    <Profiler id={name} onRender={() => (commits[name] = commits[name]! + 1)}>
      <View ref={views[name]} className="flex-1 bg-[#ff0000] dark:bg-[#0000ff] p-8">
        <Text className="text-[#ffffff] dark:text-[#ffff00]">{`${name}: native colour pair`}</Text>
      </View>
    </Profiler>
  );
}

async function settle(scheme: "light" | "dark") {
  await waitFor(() => expect(Appearance.getColorScheme()).toBe(scheme), { timeout: 5000 });
  // Android recreates the Activity for the new scheme.
  await pause(1500);
}

describe("native colour pairs", () => {
  it("a scheme switch recolours the top screen and one back in the stack without a React render", async () => {
    Appearance.setColorScheme("light");
    await settle("light");
    const navigation = createRef<Navigation>();
    await render(
      <NavigationContainer ref={navigation as never}>
        <Stack.Navigator>
          <Stack.Screen name="Home">{() => <Screen name="Home" />}</Stack.Screen>
          <Stack.Screen name="Detail">{() => <Screen name="Detail" />}</Stack.Screen>
        </Stack.Navigator>
      </NavigationContainer>,
    );
    await waitFor(() => expect(navigation.current?.isReady()).toBe(true));
    navigation.current!.dispatch({ type: "PUSH", payload: { name: "Detail" } });
    await waitFor(() => expect(views.Detail!.current).not.toBeNull(), { timeout: 5000 });
    await pause(1000);
    expect(views.Home!.current!.backgroundColor).toBe(LIGHT);
    expect(views.Detail!.current!.backgroundColor).toBe(LIGHT);
    const before = { ...commits };

    Appearance.setColorScheme("dark");
    await settle("dark");
    expect(views.Detail!.current!.backgroundColor).toBe(DARK);
    // Neither screen rendered for the switch: native switched the colours.
    expect(commits).toEqual(before);

    navigation.current!.dispatch({ type: "POP", payload: { count: 1 } });
    await pause(1000);
    expect(views.Home!.current!.backgroundColor).toBe(DARK);

    Appearance.setColorScheme("auto");
    // The fixed pauses alone add up to the default 5 s timeout.
  }, 15_000);
});
