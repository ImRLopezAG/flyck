import { createFileRoute } from "nitro-router";

export const Route = createFileRoute("/settings/haptics")({ screen: { title: "Haptics" } });
