import { createFileRoute } from "flyck";
import { Application, ScrollView, ScrollViewContent, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { Item } from "../../../components/Item";

// Upstream's home screen: one row per example, in the same order.
export const Route = createFileRoute("/_tabs/examples/")({
  screen: { title: "Home" },
  component: function Home() {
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
          <ScrollViewContent layout={{ flexGrow: 1 }}>
            <Item text="Scroll content offsets" to="/examples/scroll-content-offset" />
            <Item text="Images" to="/examples/images" />
            <Item text="Animations" to="/examples/animations" />
            <Item text="Typography" to="/examples/typography" />
            <Item text="Text Input" to="/examples/text-input" />
            <Item text="Linear gradients" to="/examples/linear-gradient" />
            {Application.supportsShadows && <Item text="Shadows" to="/examples/shadows" />}
            <Item text="Colors" to="/examples/colors" />
            <Item text="Appearance" to="/examples/appearance" />
            <Item text="Alpha masks" to="/examples/masked-view" />
            <Item text="Native List" to="/examples/list" />
            <Item text="Scroll view" to="/examples/scroll-view" />
            <Item text="Scroll view in a sheet" to="/examples/scroll-view-sheet" />
            <Item text="Platform select" to="/examples/platform" />
            <Item text="Modal" to="/examples/modal" search={{ depth: 1 }} />
            <Item text="Nested modal" to="/examples/nested-modal" />
            <Item text="Sheet options" to="/examples/sheet-options" search={{ depth: 1 }} />
          </ScrollViewContent>
        </ScrollView>
      </View>
    );
  },
});
