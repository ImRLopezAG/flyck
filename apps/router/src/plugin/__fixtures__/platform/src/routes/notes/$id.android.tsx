import { createFileRoute } from "nitro-router";

export const Route = createFileRoute("/notes/$id")({ screen: { title: "Note (Android)" } });
