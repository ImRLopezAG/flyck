import { createFileRoute, useRouter } from "flyck";
import { Button, Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";
import { ME } from "../../../app/directory";
import { useProfile } from "../../../app/profile";
import { Avatar } from "../../../app/ui";

// The profile, pushed from You: a large avatar with Edit photo, then each field as a native row
// that opens its editor.
export const Route = createFileRoute("/_tabs/you/profile")({
  screen: { title: "Profile" },
  component: function Profile() {
    const profile = useProfile();
    const router = useRouter();
    const edit = (field: string) => void router.navigate({ to: "/you/edit/$field", params: { field } });
    return (
      <ScrollView>
        <ScrollViewContent>
          <View layout={{ alignItems: "center", gap: 8, paddingVertical: 20 }}>
            <Avatar image={ME.avatar} size={120} />
            <Button title="Edit photo" ios={{ variant: "plain" }} android={{ variant: "text" }} />
          </View>
          <Form>
            <Section>
              <ListItem title="Name" trailing={profile.name} disclosure onPress={() => edit("name")} />
              <ListItem title="About" trailing={profile.about} disclosure onPress={() => edit("about")} />
              <ListItem
                title="Username"
                trailing={`@${profile.username}`}
                disclosure
                onPress={() => edit("username")}
              />
            </Section>
            <Section>
              <ListItem title="Phone number" trailing={profile.phone} />
              <ListItem
                title="Links"
                trailing={profile.link === "" ? "Add" : profile.link}
                disclosure
                onPress={() => edit("link")}
              />
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});
