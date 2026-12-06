import { useContext } from "react";
import { Platform } from "nitro-ui-core";
import { createFileRoute, Link, useNavigate } from "nitro-router";
import { Text } from "../components/Text";
import { Screen } from "../components/Screen";
import { Button } from "../components/Button";
import { LabName } from "./__root";
import { env } from "../env";

export const Route = createFileRoute("/")({
  screen: { title: "Sync lab" },
  component: function Home() {
    const navigate = useNavigate();
    return (
      <Screen>
        <Text>{`provider: ${useContext(LabName)}`}</Text>
        <Text>{`env: ${String(env.NITRO_PUBLIC_LAB_LABEL)}`}</Text>
        <Button label="Open note 42" onPress={() => void navigate({ to: "/notes/$id", params: { id: "42" } })} />
        <Button label="Open missing" onPress={() => void navigate({ to: "/notes/$id", params: { id: "missing" } })} />
        <Button label="Open tabs" onPress={() => void navigate({ to: "/a" })} />
        <Link to="/lab">
          <Text>Open Sync lab</Text>
        </Link>
        <Button label="Data lab" onPress={() => void navigate({ to: "/data" })} />
        <Button label="Widgets and Live Activities" onPress={() => void navigate({ to: "/activity" })} />
        <Button label="Wave A lab" onPress={() => void navigate({ to: "/wave-a" })} />
        <Button label="Prevent-remove lab" onPress={() => void navigate({ to: "/prevent" })} />
        <Button label="Status bar and orientation" onPress={() => void navigate({ to: "/bars" })} />
        <Button label="Native UI" onPress={() => void navigate({ to: "/ui" })} />
        {Platform.OS === "android" ? (
          <Button label="Android only" onPress={() => void navigate({ to: "/android-only" })} />
        ) : null}
        <Button label="Native bars and modals" onPress={() => void navigate({ to: "/native-bars" })} />
        <Button label="Shared controls" onPress={() => void navigate({ to: "/controls" })} />
        <Button label="Native conformance" onPress={() => void navigate({ to: "/conformance" })} />
        <Button label="App state log" onPress={() => void navigate({ to: "/app-state" })} />
        <Button label="Shared set" onPress={() => void navigate({ to: "/shared-set" })} />
        <Button label="Theme" onPress={() => void navigate({ to: "/theme" })} />
        <Button label="Style theme lab" onPress={() => void navigate({ to: "/style-theme-lab" })} />
        <Button label="Accessibility lab" onPress={() => void navigate({ to: "/a11y-lab" })} />
        <Button label="Forms lab" onPress={() => void navigate({ to: "/forms-lab" })} />
        <Button label="Account (protected)" onPress={() => void navigate({ to: "/account" })} />
        <Button label="Compose (log in to continue)" onPress={() => void navigate({ to: "/compose" })} />
      </Screen>
    );
  },
});
