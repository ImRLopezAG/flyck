import { useEffect, useSyncExternalStore, type Ref } from "react";
import { createStackNavigator, NavigationContainer, useNavigation, usePreventRemove } from "nitro-ui-navigation";
import { Text } from "nitro-ui-renderer";
import { Button } from "./components/Button";
import { Screen } from "./components/Screen";

// A plain nitro-ui-navigation stack for the #933 patch: a guarded screen that prevents its own
// removal, pushed as a card or presented as a sheet. Every native removal attempt is counted.

interface PreventState {
  prevent: boolean;
  /** Removal attempts `usePreventRemove` blocked. */
  attempts: number;
  /** `beforeRemove` events the guarded screen received. */
  beforeRemove: number;
}

let state: PreventState = { prevent: true, attempts: 0, beforeRemove: 0 };
const listeners = new Set<() => void>();
const update = (next: Partial<PreventState>) => {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
};

export const preventLab = {
  get: () => state,
  reset: () => update({ prevent: true, attempts: 0, beforeRemove: 0 }),
  setPrevent: (prevent: boolean) => update({ prevent }),
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const Stack = createStackNavigator();

function Home() {
  const navigation = useNavigation<{ navigate(name: string): void }>();
  return (
    <Screen>
      <Text>Prevent-remove lab</Text>
      <Button label="Push guarded" onPress={() => navigation.navigate("Guarded")} />
      <Button label="Present guarded sheet" onPress={() => navigation.navigate("GuardedSheet")} />
    </Screen>
  );
}

function Guarded() {
  // Read the store from the hook's return value: React Compiler caches other reads.
  const current = useSyncExternalStore(subscribe, preventLab.get);
  const navigation = useNavigation<{ addListener(event: "beforeRemove", listener: () => void): () => void }>();
  usePreventRemove(current.prevent, () => update({ attempts: preventLab.get().attempts + 1 }));
  useEffect(
    () => navigation.addListener("beforeRemove", () => update({ beforeRemove: preventLab.get().beforeRemove + 1 })),
    [navigation],
  );
  return (
    <Screen>
      <Text>{`prevent: ${current.prevent ? "on" : "off"}`}</Text>
      <Text>{`attempts: ${current.attempts}`}</Text>
      <Text>{`beforeRemove: ${current.beforeRemove}`}</Text>
      <Button
        label={current.prevent ? "Allow removal" : "Prevent removal"}
        onPress={() => preventLab.setPrevent(!current.prevent)}
      />
    </Screen>
  );
}

export function PreventLab({ containerRef }: { containerRef?: Ref<unknown> }) {
  return (
    <NavigationContainer ref={containerRef as never}>
      <Stack.Navigator>
        <Stack.Screen name="Home" component={Home} options={{ title: "Prevent remove" }} />
        <Stack.Screen name="Guarded" component={Guarded} options={{ title: "Guarded" }} />
        <Stack.Screen
          name="GuardedSheet"
          component={Guarded}
          options={{ title: "Guarded sheet", presentation: "modal" }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
