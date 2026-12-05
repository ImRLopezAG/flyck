import { createFileRoute, useRouter } from "nitro-router";
import { PlayerBar } from "../../../components/PlayerBar";

export const Route = createFileRoute("/_tabs/@player/queue")({
  screen: { headerShown: false },
  component: function Queue() {
    const router = useRouter();
    return (
      <PlayerBar action="Close" onAction={() => router.history.back()}>
        Player: queue
      </PlayerBar>
    );
  },
});
