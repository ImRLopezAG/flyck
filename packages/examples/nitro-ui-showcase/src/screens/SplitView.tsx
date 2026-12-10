import { useNavigate, useRouter } from "flyck";
import { useSplitView } from "nitro-ui-navigation";
import { ScrollView, ScrollViewContent, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { Action, Item } from "../components/Item";
import { Text } from "../components/Text";

// Upstream's SplitViewScreen, one route per screen of its split navigator.

export const notes = ["River walk", "Market list", "Trip ideas", "Reading notes"];

export function NotesScreen() {
  const insets = useSafeAreaInsets();
  return (
    <View
      layout={{
        flex: 1,
        paddingTop: insets.top,
        paddingRight: insets.right,
        paddingBottom: insets.bottom,
        paddingLeft: insets.left,
      }}
    >
      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent>
          {notes.map((title) => (
            <Item key={title} text={title} to="/split/$note" params={{ note: title }} />
          ))}
        </ScrollViewContent>
      </ScrollView>
    </View>
  );
}

function usePadding() {
  const insets = useSafeAreaInsets();
  return {
    flex: 1,
    paddingTop: insets.top + 20,
    paddingRight: insets.right + 20,
    paddingBottom: insets.bottom,
    paddingLeft: insets.left + 20,
  } as const;
}

export function NoteScreen({ title }: { title: string }) {
  const navigate = useNavigate();
  const { isCollapsed, displayMode, showSidebar, hideSidebar, isInspectorVisible, showInspector, hideInspector } =
    useSplitView();
  return (
    <View layout={usePadding()}>
      <Text fontSize={22}>{title}</Text>
      <Text fontSize={14} color="gray" layout={{ marginTop: 8, marginBottom: 12 }}>
        {isCollapsed ? "One stack: Back returns to the notes." : "Two columns: the notes stay beside this one."}
      </Text>
      <Action text="Push its info" onTap={() => void navigate({ to: "/split/info/$note", params: { note: title } })} />
      <Action
        text={isInspectorVisible ? "Hide its details" : "Show its details"}
        onTap={isInspectorVisible ? hideInspector : showInspector}
      />
      {!isCollapsed && (
        <Action
          text={displayMode === "detailOnly" ? "Show the notes" : "Hide the notes"}
          onTap={displayMode === "detailOnly" ? showSidebar : hideSidebar}
        />
      )}
    </View>
  );
}

export function NoteDetails({ title }: { title: string }) {
  const { hideInspector } = useSplitView();
  return (
    <View layout={usePadding()}>
      <Text fontSize={17}>{title}</Text>
      <Text fontSize={14} color="gray" layout={{ marginTop: 8, marginBottom: 12 }}>
        4 paragraphs, edited today
      </Text>
      <Action text="Close" onTap={hideInspector} />
    </View>
  );
}

export function NoteInfoScreen({ title }: { title: string }) {
  const router = useRouter();
  return (
    <View layout={usePadding()}>
      <Text fontSize={22}>{`About ${title}`}</Text>
      <Action text="Back" onTap={() => router.history.back()} />
      <Item text="Close the note" to="/split" />
    </View>
  );
}
