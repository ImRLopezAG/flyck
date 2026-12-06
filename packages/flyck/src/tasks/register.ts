import { defineExtension } from "../extensions";
import { registerTasks } from "./registry";

defineExtension({ name: "@flyck/tasks", bootstrap: ({ tasks }) => registerTasks(tasks) });
