import { createFileRoute, useRouter } from "nitro-router";
import { Text } from "../../components/Text";
import { Button } from "../../components/Button";
import { Screen } from "../../components/Screen";
import { session } from "../../auth";

export const Route = createFileRoute("/_authed/account")({
  screen: { title: "Account" },
  loader: ({ context }) => ({ owner: context.user.id }),
  component: function Account() {
    const router = useRouter();
    const { owner } = Route.useLoaderData();
    return (
      <Screen>
        <Text>{`Signed in as ${owner}`}</Text>
        <Button
          label="Log out"
          onPress={() => {
            session.user = null;
            void router.invalidate();
          }}
        />
      </Screen>
    );
  },
});
