import { createRef } from "react";
import { describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { createStackNavigator, NavigationContainer } from "nitro-ui-navigation";
import { Text } from "nitro-ui-renderer";

// Regression cases for nitro-ui issues #932 and #955: on iOS, overlapping stack
// updates made UIKit report pops nobody asked for, and JS state lost routes.

type Navigation = {
  dispatch(action: object): void;
  getRootState(): { routes: { name: string; key: string }[] } | undefined;
  isReady(): boolean;
};

const Stack = createStackNavigator();

function Screen({ label }: { label: string }) {
  return <Text>{label}</Text>;
}

function names(ref: { current: Navigation | null }) {
  return ref.current?.getRootState()?.routes.map((route) => route.name) ?? [];
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function mount(onReady?: (navigation: Navigation) => void) {
  const ref = createRef<Navigation>();
  await render(
    <NavigationContainer ref={ref as never} onReady={() => onReady?.(ref.current!)}>
      <Stack.Navigator>
        <Stack.Screen name="Home">{() => <Screen label="Home" />}</Stack.Screen>
        <Stack.Screen name="Detail">{() => <Screen label="Detail" />}</Stack.Screen>
        <Stack.Screen name="Other">{() => <Screen label="Other" />}</Stack.Screen>
      </Stack.Navigator>
    </NavigationContainer>,
  );
  await waitFor(() => expect(ref.current?.isReady()).toBe(true));
  return ref;
}

// UIKit reports any spurious pop on its transition's didShow, after the animation.
const settle = () => pause(1500);

describe("stack-sync", () => {
  it("reset to two routes keeps both", async () => {
    const ref = await mount();
    ref.current!.dispatch({
      type: "RESET",
      payload: { index: 1, routes: [{ name: "Home" }, { name: "Detail" }] },
    });
    await settle();
    expect(names(ref)).toEqual(["Home", "Detail"]);
  });

  it("push, pop and push 50 ms apart ends on the second push", async () => {
    const ref = await mount();
    ref.current!.dispatch({ type: "PUSH", payload: { name: "Detail" } });
    await pause(50);
    ref.current!.dispatch({ type: "POP", payload: { count: 1 } });
    await pause(50);
    ref.current!.dispatch({ type: "PUSH", payload: { name: "Other" } });
    await settle();
    expect(names(ref)).toEqual(["Home", "Other"]);
  });

  it("a pop and push during the first push's animation ends on the second push", async () => {
    const ref = await mount();
    ref.current!.dispatch({ type: "PUSH", payload: { name: "Detail" } });
    await pause(150);
    ref.current!.dispatch({ type: "POP", payload: { count: 1 } });
    await pause(50);
    ref.current!.dispatch({ type: "PUSH", payload: { name: "Other" } });
    await settle();
    expect(names(ref)).toEqual(["Home", "Other"]);
  });

  it("a push dispatched in the tick the container becomes ready stays applied", async () => {
    const ref = await mount((navigation) => navigation.dispatch({ type: "PUSH", payload: { name: "Detail" } }));
    await settle();
    expect(names(ref)).toEqual(["Home", "Detail"]);
  });

  it("replacing every screen at once keeps only the new screens", async () => {
    const ref = await mount();
    ref.current!.dispatch({ type: "PUSH", payload: { name: "Detail" } });
    await settle();
    ref.current!.dispatch({
      type: "RESET",
      payload: { index: 1, routes: [{ name: "Other" }, { name: "Detail" }] },
    });
    await settle();
    expect(names(ref)).toEqual(["Other", "Detail"]);
  });
});
