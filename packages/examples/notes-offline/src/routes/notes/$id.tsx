import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "nitro-ui-core";
import { createFileRoute, useRouter, useScaledFontSize, useTheme } from "nitro-router";
import { useAppStateEffect } from "nitro-router/state";
import { ScrollView, TextField } from "nitro-router/ui";
import { ScrollViewContent, Text, useSafeAreaInsets, View } from "nitro-ui-renderer";
import { isBlank, longDate, newId } from "../../logic";
import { deleteNote, getNote, saveNote, useNote } from "../../notes";
import { deleteWithUndo } from "../../undo";

/** How long typing pauses before the note is written to the local database. */
const AUTOSAVE_MS = 400;

type FocusableField = { focus(): boolean };

// One note, edited in place. `notes://notes/new` starts a blank one with the keyboard up. Every
// change is saved to the local database as you type; going back just goes back, and a note left
// empty is not kept.
export const Route = createFileRoute("/notes/$id")({
  // The editor reads on the plain background, as in Notes; the list sits on the grouped grey instead.
  screen: ({ theme }) => ({
    title: "",
    contentBackgroundColor: theme?.colors.background,
    // iOS: a clear bar, so the note scrolls under the back and menu buttons as in Notes. Android: the page surface.
    headerBackgroundColor: Platform.OS === "ios" ? "transparent" : theme?.colors.background,
  }),
  keyboard: { avoid: "inset", dismissOnScroll: "interactive" },
  component: function Editor() {
    const { id: param } = Route.useParams();
    const router = useRouter();
    const { colors } = useTheme();
    const insets = useSafeAreaInsets();
    const scaled = useScaledFontSize();
    // `new` is a note that does not exist until it has text; it gets its own id here.
    const [id] = useState(() => (param === "new" ? newId() : param));
    const isNew = param === "new";
    const stored = useNote(id);
    const [title, setTitle] = useState(() => getNote(id)?.title ?? "");
    const [body, setBody] = useState(() => getNote(id)?.body ?? "");
    const latest = useRef({ title, body });
    latest.current = { title, body };
    const leaving = useRef(false);
    const titleField = useRef<FocusableField | null>(null);

    /** Writes what is on screen: the text so far, or, for an emptied note, a delete. */
    const flush = useCallback(async () => {
      if (leaving.current) return;
      const fields = latest.current;
      if (isBlank(fields)) {
        if (getNote(id) !== undefined) await deleteNote(id);
        return;
      }
      await saveNote(id, fields);
    }, [id]);

    useEffect(() => {
      const timer = setTimeout(() => void flush(), AUTOSAVE_MS);
      return () => clearTimeout(timer);
    }, [title, body, flush]);
    // Leaving the screen or the app writes the last keystrokes at once.
    useEffect(() => () => void flush(), [flush]);
    useAppStateEffect((state) => {
      if (state !== "active") void flush();
    });
    useEffect(() => {
      if (!isNew) return;
      const timer = setTimeout(() => titleField.current?.focus(), 350);
      return () => clearTimeout(timer);
    }, [isNew]);

    const remove = useCallback(() => {
      leaving.current = true;
      const existed = getNote(id) !== undefined;
      router.history.back();
      if (!existed) return;
      void deleteWithUndo(id);
    }, [id, router]);
    const ios = Platform.OS === "ios";
    Route.useScreenOptions({
      headerRightItems: [
        {
          title: "More",
          icon: "ellipsis.circle",
          android: { icon: "ic_more_vert" },
          menu: [{ title: "Delete", icon: ios ? "trash" : "ic_delete", destructive: true, onPress: remove }],
        },
      ],
    });

    return (
      <View layout={{ flex: 1 }} style={{ background: colors.background }}>
        <ScrollView layout={{ flex: 1 }}>
          <ScrollViewContent>
            <View
              layout={{
                minHeight: "100%",
                paddingTop: (ios ? 0 : insets.top) + 12,
                paddingBottom: insets.bottom + 24,
                // The Material text field adds its own 16dp inside, so Android needs less here.
                paddingHorizontal: (ios ? 20 : 4) + insets.left,
                gap: 2,
              }}
            >
              <Text fontSize={scaled(13)} textAlign="center" style={{ opacity: 0.6 }}>
                {longDate(stored?.updatedAt ?? Date.now())}
              </Text>
              <TextField
                value={title}
                onChangeText={setTitle}
                placeholder="Title"
                {...({ ref: titleField } as object)}
                borderless
                autoCapitalize="sentences"
                returnKeyType="next"
              />
              <TextField
                value={body}
                onChangeText={setBody}
                placeholder="Note"
                borderless
                multiline
                autoCapitalize="sentences"
                layout={{ flexGrow: 1, minHeight: 320 }}
              />
            </View>
          </ScrollViewContent>
        </ScrollView>
      </View>
    );
  },
});
