import { Platform } from "nitro-ui-core";
import { createFileRoute, useRouter } from "nitro-router";
import { TextField, toast } from "nitro-router/ui";
import { useState } from "react";
import { Screen } from "../../components/Screen";

// A full-screen form: it can't be swiped away, so Close leads and Save confirms.
export const Route = createFileRoute("/native-bars/full")({
  presentation: "fullScreen",
  component: function FullForm() {
    const router = useRouter();
    const [name, setName] = useState("");
    Route.useScreenOptions({
      title: "New event",
      // Android's full-screen dialog already leads with an X.
      ...(Platform.OS === "ios"
        ? {
            headerLeftItems: [
              {
                title: "Close",
                ios: { systemItem: "close" },
                onPress: () => router.history.back(),
              },
            ],
          }
        : {}),
      headerRightItems: [
        {
          title: "Save",
          style: "prominent",
          disabled: name.trim() === "",
          onPress: () => {
            toast({ title: `Saved ${name.trim()}` });
            router.history.back();
          },
        },
      ],
    });
    return (
      <Screen>
        <TextField value={name} placeholder="Event name" onChangeText={setName} />
      </Screen>
    );
  },
});
