import { createFileRoute } from "flyck";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { Item } from "../../../components/Item";

// Upstream presents a modal with a stack of its own. Here the modal pushes its next screen as
// another route; see the README for how that differs.
export const Route = createFileRoute("/_tabs/examples/nested-modal")({
  presentation: "modal",
  screen: { title: "Nested modal" },
  component: function NestedModal() {
    return (
      <ScrollView>
        <ScrollViewContent>
          <Item text="Push a screen" to="/examples/nested-modal-platform" />
        </ScrollViewContent>
      </ScrollView>
    );
  },
});
