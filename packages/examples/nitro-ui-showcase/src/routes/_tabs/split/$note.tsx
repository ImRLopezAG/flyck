import { createFileRoute } from "flyck";
import { NoteDetails, NoteScreen } from "../../../screens/SplitView";

export const Route = createFileRoute("/_tabs/split/$note")({
  screen: ({ params }) => ({
    title: params.note,
    inspector: <NoteDetails title={params.note} />,
    inspectorTitle: "Details",
  }),
  component: function Note() {
    return <NoteScreen title={Route.useParams().note} />;
  },
});
