import { useQueryClient } from "@tanstack/react-query";
import { Platform } from "nitro-ui-core";
import { createFileRoute, useRouter } from "nitro-router";
import { Button, TextField, toast, VStack } from "nitro-router/ui";
import { useState } from "react";
import { Screen } from "../../../../components/Screen";
import { addNote } from "../../../../api";
import { notesQuery } from "../../../../queryClient";

// A modal with Close and Done in its bar, which asks before throwing away a draft. Android's
// full-screen dialog leads with its own X, so Close shows on iOS only.
let hasDraft = false;

export const Route = createFileRoute("/_authed/_tabs/notes/new")({
  presentation: "modal",
  screen: { title: "New note" },
  onBeforeRemove: (event) => {
    if (!hasDraft) return;
    event.preventDefault();
    toast.warning("Save or clear the draft first");
  },
  component: function NewNote() {
    const router = useRouter();
    const queryClient = useQueryClient();
    const [title, setTitle] = useState("");
    hasDraft = title.trim() !== "";
    const save = () => {
      const note = addNote(title.trim());
      hasDraft = false;
      void queryClient.invalidateQueries({ queryKey: notesQuery.queryKey });
      void router.navigate({
        to: "/notes/$id",
        params: { id: note.id },
        replace: true,
        toast: { title: "Note saved" },
      });
    };
    Route.useScreenOptions({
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
          title: "Done",
          style: "prominent",
          ios: { systemItem: "done" },
          disabled: !hasDraft,
          onPress: save,
        },
      ],
    });
    return (
      <Screen>
        <VStack spacing={12}>
          <TextField value={title} placeholder="Title" onChangeText={setTitle} />
          <Button title="Clear" onPress={() => setTitle("")} />
          <Button
            title="Discard"
            role="destructive"
            onPress={() => {
              hasDraft = false;
              router.history.back();
            }}
          />
        </VStack>
      </Screen>
    );
  },
});
