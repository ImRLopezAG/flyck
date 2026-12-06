// permissions — begin
import { createFileRoute } from "nitro-router";
// Loading this module is what lets a route's `permissions` option find its checks.
import "nitro-router/permissions";
import { Text } from "../components/Text";
import { Button } from "../components/Button";
import { Screen } from "../components/Screen";

// Needs the camera: until it is granted the route shows `permissionComponent`, which explains why
// first and shows the system prompt only from its button.
export const Route = createFileRoute("/permissions-camera")({
  permissions: ["camera"],
  screen: { title: "Scanner" },
  permissionComponent: ({ status, request, openSettings }) => (
    <Screen>
      <Text>{status === "blocked" ? "Camera access is off" : "Scan codes with the camera"}</Text>
      <Text>{`status: ${status}`}</Text>
      {status === "blocked" ? (
        <Button label="Open Settings" onPress={() => void openSettings()} />
      ) : (
        <Button label="Allow camera" onPress={() => void request()} />
      )}
    </Screen>
  ),
  component: () => (
    <Screen>
      <Text>Scanner ready</Text>
    </Screen>
  ),
});
// permissions — end
