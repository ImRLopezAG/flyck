// What `@flyck/tasks/plugin` imports at the top of the app's router entry: the package's
// registration, and every task file in the app's tasks folder.
import { tasks } from "virtual:flyck/tasks";
import { configureTasks } from "./register";

configureTasks(tasks);
