import { createFileRoute } from "nitro-router";
import Button from "../components/Button";

export const Route = createFileRoute("/")({ component: Button });
