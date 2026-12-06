import { useRef, useState } from "react";
import { createFileRoute } from "nitro-router";
import { LiveActivity, reloadWidgets, setWidgetData, widgetUrl, type LiveActivityHandle } from "nitro-router/activity";
import { Text } from "../components/Text";
import { Button } from "../components/Button";
import { Screen } from "../components/Screen";

type Delivery = { title: string; text: string; progress: number };

export const Route = createFileRoute("/activity")({
  screen: { title: "Widgets and Live Activities" },
  component: function ActivityLab() {
    const [status, setStatus] = useState("idle");
    const delivery = useRef<LiveActivityHandle<Delivery> | undefined>(undefined);
    const run = (label: string, action: () => void) => {
      try {
        action();
        setStatus(label);
      } catch (error) {
        setStatus(`${label} failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    };
    return (
      <Screen>
        <Text>{`status: ${status}`}</Text>
        <Button
          label="Set today widget to note 42"
          onPress={() =>
            run("widget data set", () => {
              setWidgetData("today", { title: "Note 42", url: widgetUrl({ to: "/notes/$id", params: { id: "42" } }) });
              reloadWidgets("today");
            })
          }
        />
        <Button
          label="Start delivery"
          onPress={() =>
            run("delivery started", () => {
              delivery.current = LiveActivity.start("delivery", {
                state: { title: "Delivery", text: "Packed", progress: 20 },
                url: { to: "/notes/$id", params: { id: "9" } },
              });
            })
          }
        />
        <Button
          label="Update delivery"
          onPress={() =>
            run("delivery updated", () =>
              delivery.current?.update({ title: "Delivery", text: "On the way", progress: 70 }),
            )
          }
        />
        <Button label="End delivery" onPress={() => run("delivery ended", () => delivery.current?.end())} />
      </Screen>
    );
  },
});
