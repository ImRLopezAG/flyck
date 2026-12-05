import { useNavigate } from "nitro-router";
import { PlayerBar } from "../../../components/PlayerBar";

// The player slot when its location matches none of its routes, as on a cold start.
export default function PlayerDefault() {
  const navigate = useNavigate();
  return (
    <PlayerBar action="Open queue" onAction={() => void navigate({ to: "/queue", slot: "player" })}>
      Player: nothing playing
    </PlayerBar>
  );
}
