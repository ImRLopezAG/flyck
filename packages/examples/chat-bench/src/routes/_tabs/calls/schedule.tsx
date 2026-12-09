import { useT } from "@flyck/i18n";
import { schedule } from "@flyck/notifications";
import { createFileRoute, useRouter } from "flyck";
import { Button, DatePicker, Form, ListItem, Picker, Section, toast } from "@flyck/ui";
import { ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";
import { useState } from "react";
import { PEOPLE } from "../../../app/directory";

/** Half an hour from now, on the minute. */
const soon = () => new Date(Math.ceil((Date.now() + 30 * 60_000) / 60_000) * 60_000);

// Calls › Schedule: who and when, with the native date picker and a menu picker. Saving sets a
// local notification for that time that opens the chat.
export const Route = createFileRoute("/_tabs/calls/schedule")({
  screen: ({ t }) => ({ title: t("Schedule a call") }),
  component: function ScheduleCall() {
    const t = useT();
    const router = useRouter();
    const [who, setWho] = useState(0);
    const [when, setWhen] = useState(soon);
    const person = PEOPLE[who]!;
    const save = () => {
      void schedule({
        title: t("Call with {name}", { name: person.name }),
        body: t("Your scheduled call starts now."),
        to: "/chats/$chatId",
        params: { chatId: person.id },
        trigger: { at: when },
        channel: "messages",
      }).then(
        () => {
          toast.success({ title: t("Call scheduled") });
          router.history.back();
        },
        () => toast.error({ title: t("Allow notifications to get a reminder") }),
      );
    };
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header={t("Who")}>
              <Picker
                title={t("Contact")}
                options={PEOPLE.map((entry) => entry.name)}
                selectedIndex={who}
                onChange={setWho}
              />
            </Section>
            <Section header={t("When")} footer={t("You get a notification at this time.")}>
              <DatePicker value={when} min={new Date()} mode="datetime" onChange={setWhen} />
            </Section>
            <Section>
              <ListItem title={person.phone} subtitle={t("Mobile")} />
            </Section>
          </Form>
          <View layout={{ paddingHorizontal: 20, paddingVertical: 12 }}>
            <Button
              title={t("Schedule")}
              ios={{ variant: "prominent", size: "large" }}
              android={{ variant: "filled" }}
              layout={{ alignSelf: "stretch" }}
              onPress={save}
            />
          </View>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});
