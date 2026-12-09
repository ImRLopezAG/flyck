import { createFileRoute } from "flyck";
import { NoteInfoScreen } from "../../../screens/SplitView";

export const Route = createFileRoute("/_tabs/split/info/$note")({
  screen: { title: "Info" },
  component: function NoteInfo() {
    return <NoteInfoScreen title={Route.useParams().note} />;
  },
});
