import { createFileRoute, redirect } from "flyck";

// The app opens on the Examples tab.
export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/examples" });
  },
});
