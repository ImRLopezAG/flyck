import { createFileRoute } from "flyck";

export const Route = createFileRoute("/notes/$id")({ screen: { title: "Note (Android)" } });
