import { createFileRoute } from "flyck";
import { ListItem, Section, Form } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { CONTACT } from "../../../chat/conversation";

/** Recent calls: a fixed log, for the tab. */
const CALLS = [
  { id: "c1", name: CONTACT.name, kind: "Outgoing video", when: "Yesterday" },
  { id: "c2", name: CONTACT.name, kind: "Missed voice", when: "Monday" },
  { id: "c3", name: CONTACT.name, kind: "Incoming voice", when: "Last week" },
] as const;

export const Route = createFileRoute("/_tabs/calls/")({
  screen: { title: "Calls" },
  component: function Calls() {
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header="Recent">
              {CALLS.map((call) => (
                <ListItem key={call.id} title={call.name} subtitle={`${call.kind} · ${call.when}`} />
              ))}
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});
