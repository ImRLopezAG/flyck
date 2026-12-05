import { createFileRoute, redirect } from "nitro-router";

// The app opens on the notes tab.
export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/notes" });
  },
});
