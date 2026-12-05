import { useMemo, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "nitro-router";
import { TapGestureRecognizer, View } from "nitro-ui-renderer";
import { Text } from "../../../components/Text";
import { Button } from "../../../components/Button";
import { Screen } from "../../../components/Screen";
import { EventLog } from "../../../components/EventLog";
import { logged } from "../../../eventLog";

/** A compact tappable label for the navigation bar. */
function BarButton({ label, onPress }: { label: string; onPress: () => void }) {
  const handler = useRef(onPress);
  handler.current = onPress;
  const gestures = useMemo(() => {
    const tap = new TapGestureRecognizer();
    tap.onTap = () => handler.current();
    return [tap];
  }, []);
  return (
    <View gestureRecognizers={gestures} layout={{ paddingHorizontal: 12, paddingVertical: 6 }}>
      <Text color={0xff8c00ff}>{label}</Text>
    </View>
  );
}

/** Renders inside the navigation bar, and still reads the screen's own route params. */
function MessageTitle() {
  const { id } = Route.useParams();
  return <Text fontSize={17}>{`Note ${id}`}</Text>;
}

export const Route = createFileRoute("/_tabs/a/$id")({
  ...logged("message"),
  screen: ({ params }) => ({ title: `Message ${params.id}`, headerTitle: () => <MessageTitle /> }),
  component: function Message() {
    const { id } = Route.useParams();
    const navigate = useNavigate();
    const [count, setCount] = useState(0);
    Route.useScreenOptions({
      headerRight: () => <BarButton label={`Count ${count}`} onPress={() => setCount((value) => value + 1)} />,
    });
    return (
      <Screen>
        <EventLog />
        <Text>{`Message ${id}`}</Text>
        <Text>{`count: ${count}`}</Text>
        <Button
          label={`Open message ${Number(id) + 1}`}
          onPress={() => void navigate({ to: "/a/$id", params: { id: String(Number(id) + 1) } })}
        />
        <Button label="Share (sheet)" onPress={() => void navigate({ to: "/a/share" })} />
      </Screen>
    );
  },
});
