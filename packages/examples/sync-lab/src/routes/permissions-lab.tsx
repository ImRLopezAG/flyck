// permissions — begin
import { createFileRoute } from "nitro-router";
import { permissions, usePermission, type PermissionName } from "nitro-router/permissions";
import { Text } from "../components/Text";
import { Button } from "../components/Button";
import { Screen } from "../components/Screen";

const NAMES: PermissionName[] = ["camera", "microphone", "photos", "contacts", "location", "notifications"];

function Row({ name }: { name: PermissionName }) {
  const { status, request } = usePermission(name);
  return (
    <>
      <Text>{`${name}: ${status}`}</Text>
      <Button label={`Request ${name}`} onPress={() => void request()} />
    </>
  );
}

// Device checks for the permissions API and the explain-first route. `myapp://permissions-lab` opens it.
export const Route = createFileRoute("/permissions-lab")({
  screen: { title: "Permissions lab" },
  component: function PermissionsLab() {
    const navigate = Route.useNavigate();
    return (
      <Screen>
        {NAMES.map((name) => (
          <Row key={name} name={name} />
        ))}
        <Button label="Open Settings" onPress={() => void permissions.openSettings()} />
        <Button label="Open the camera screen" onPress={() => void navigate({ to: "/permissions-camera" })} />
      </Screen>
    );
  },
});
// permissions — end
